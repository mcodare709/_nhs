import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { normalisePracticeTotals } from './practiceTotals'
import './App.css'

const asCount = (value) => Math.max(0, Math.floor(Number(value) || 0))
const formatCount = (value) => new Intl.NumberFormat('zh-TW').format(value)
const csvCell = (value) => {
  let text = String(value ?? '')
  if (/^[=+\-@]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [profiles, setProfiles] = useState({})
  const [records, setRecords] = useState([])
  const [globalTotals, setGlobalTotals] = useState({ scripture: 0, prostration: 0 })
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [scriptureCount, setScriptureCount] = useState('')
  const [prostrationCount, setProstrationCount] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [editScripture, setEditScripture] = useState('')
  const [editProstration, setEditProstration] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const loadData = useCallback(async (userId) => {
    setLoading(true)
    const [profileResult, recordsResult, profilesResult, totalsResult] = await Promise.all([
      supabase.from('profiles').select('display_name, role').eq('id', userId).single(),
      supabase
        .from('records')
        .select('id, user_id, scripture_count, prostration_count, created_at, updated_at')
        .order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, display_name'),
      supabase.rpc('get_global_practice_totals'),
    ])
    setLoading(false)

    const error = profileResult.error || recordsResult.error || profilesResult.error
    if (error) {
      setMessage(`讀取資料失敗：${error.message}`)
      return
    }

    setProfile(profileResult.data)
    setRecords(recordsResult.data ?? [])
    setProfiles(
      Object.fromEntries((profilesResult.data ?? []).map((item) => [item.id, item.display_name])),
    )
    if (totalsResult.error) {
      setMessage(`全體總數載入失敗：${totalsResult.error.message}`)
    } else {
      setGlobalTotals(normalisePracticeTotals(totalsResult.data))
    }
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => setSession(nextSession))
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session?.user) loadData(session.user.id)
    else {
      setProfile(null)
      setRecords([])
      setGlobalTotals({ scripture: 0, prostration: 0 })
    }
  }, [session, loadData])

  async function signUp(event) {
    event.preventDefault()
    if (password !== confirmPassword) {
      setMessage('兩次輸入的密碼不一致，請重新確認。')
      return
    }
    setLoading(true)
    setMessage('')
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
        emailRedirectTo: new URL(import.meta.env.BASE_URL, window.location.origin).href,
      },
    })
    setLoading(false)
    setMessage(error ? `註冊失敗：${error.message}` : '註冊資料已送出！請前往 Email 信箱點擊確認連結，再回來登入；若沒有看到，請檢查垃圾郵件。')
  }

  async function signIn(event) {
    event.preventDefault()
    setLoading(true)
    setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    setMessage(error ? `登入失敗：${error.message}` : '登入成功。')
  }

  async function signOut() {
    await supabase.auth.signOut()
    setMessage('已登出')
  }

  function changeAuthMode(mode) {
    setAuthMode(mode)
    setMessage('')
    setConfirmPassword('')
  }

  async function addRecord(event) {
    event.preventDefault()
    const scripture = asCount(scriptureCount)
    const prostration = asCount(prostrationCount)
    if (scripture === 0 && prostration === 0) {
      setMessage('請至少輸入一個大於 0 的數字。')
      return
    }

    setLoading(true)
    setMessage('')
    const { error } = await supabase.from('records').insert({
      user_id: session.user.id,
      title: '修行紀錄',
      content: '',
      scripture_count: scripture,
      prostration_count: prostration,
    })
    setLoading(false)

    if (error) {
      setMessage(`新增失敗：${error.message}`)
      return
    }

    setScriptureCount('')
    setProstrationCount('')
    setMessage('紀錄已加入累計。')
    await loadData(session.user.id)
  }

  async function updateCounts(id, scripture, prostration, successMessage = '紀錄已更新。') {
    setLoading(true)
    setMessage('')
    const { error } = await supabase
      .from('records')
      .update({
        scripture_count: asCount(scripture),
        prostration_count: asCount(prostration),
        updated_at: new Date().toISOString(),
      })
      .eq('id', id)
    setLoading(false)

    if (error) {
      setMessage(`更新失敗：${error.message}`)
      return
    }

    setEditingId(null)
    setMessage(successMessage)
    await loadData(session.user.id)
  }

  function beginEdit(record) {
    setEditingId(record.id)
    setEditScripture(String(record.scripture_count))
    setEditProstration(String(record.prostration_count))
  }

  async function addToRecord(record, field, amount) {
    const scripture = field === 'scripture'
      ? record.scripture_count + amount
      : record.scripture_count
    const prostration = field === 'prostration'
      ? record.prostration_count + amount
      : record.prostration_count
    await updateCounts(record.id, scripture, prostration, `已累加 ${formatCount(amount)}。`)
  }

  async function deleteRecord(record) {
    if (!window.confirm('確定刪除這筆修行紀錄嗎？')) return
    setLoading(true)
    const { error } = await supabase.from('records').delete().eq('id', record.id)
    setLoading(false)
    if (error) {
      setMessage(`刪除失敗：${error.message}`)
      return
    }
    setMessage('紀錄已刪除。')
    await loadData(session.user.id)
  }

  function exportForExcel() {
    const generatedAt = new Date()
    const rows = [
      ['修行紀錄報表'],
      ['匯出時間', generatedAt.toLocaleString('zh-TW')],
      ['誦經總計（遍）', globalTotals.scripture],
      ['叩首總計（次）', globalTotals.prostration],
      [],
      ['日期', '時間', '使用者', '帳號 ID', '誦經（遍）', '叩首（次）'],
      ...records.map((record) => {
        const createdAt = new Date(record.created_at)
        return [
          createdAt.toLocaleDateString('zh-TW'),
          createdAt.toLocaleTimeString('zh-TW'),
          profiles[record.user_id] || '未設定名稱',
          record.user_id,
          record.scripture_count,
          record.prostration_count,
        ]
      }),
    ]

    const csv = `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\r\n')}`
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const date = generatedAt.toISOString().slice(0, 10)
    link.href = url
    link.download = `修行紀錄_${date}.csv`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    setMessage('Excel 報表已匯出。')
  }

  if (!session) {
    return (
      <main className="auth-page">
        <section className="auth-hero">
          <img className="auth-logo" src={`${import.meta.env.BASE_URL}club-logo.png`} alt="國北護崇青社社徽" />
          <p className="eyebrow">每日修持 · 步步累積</p>
          <h1>修行日誌</h1>
          <p className="auth-intro">安住當下，記錄每一次誦經與叩首。</p>
        </section>
        <section className="panel auth-card">
          <div className="auth-tabs" role="tablist" aria-label="帳號操作">
            <button type="button" className={authMode === 'login' ? 'active' : ''} onClick={() => changeAuthMode('login')}>登入</button>
            <button type="button" className={authMode === 'register' ? 'active' : ''} onClick={() => changeAuthMode('register')}>註冊</button>
          </div>
          <h2>{authMode === 'login' ? '歡迎回來' : '建立修行帳號'}</h2>
          {authMode === 'register' && (
            <div className="auth-notice">
              <span aria-hidden="true">✉</span>
              <p><strong>可以使用 Gmail 註冊</strong>送出後請到 Email 信箱點擊確認連結，完成確認後才可登入。</p>
            </div>
          )}
          <form className="form-stack" onSubmit={authMode === 'login' ? signIn : signUp}>
            {authMode === 'register' && <label>顯示名稱<input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="你的名稱" required /></label>}
            <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" required /></label>
            <label>
              密碼
              <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 6 個字元" minLength="6" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} required />
            </label>
            {authMode === 'register' && (
              <label>
                再次確認密碼
                <input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="再輸入一次密碼" minLength="6" autoComplete="new-password" required />
              </label>
            )}
            <label className="show-password">
              <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} />
              顯示我輸入的密碼
            </label>
            <button type="submit" className="auth-submit" disabled={loading}>{authMode === 'login' ? '登入' : '確認註冊'}</button>
          </form>
          {message && <p className="message">{message}</p>}
        </section>
      </main>
    )
  }

  const isAdmin = profile?.role === 'admin'

  return (
    <main className="page">
      <header className="topbar">
        <div className="brand-block">
          <img className="header-logo" src={`${import.meta.env.BASE_URL}club-logo.png`} alt="國北護崇青社社徽" />
          <div>
            <p className="eyebrow">修行日誌</p>
            <h1>今天，也穩穩地前進</h1>
            <p className="welcome">
              {profile?.display_name || session.user.email}
              <span className={`badge ${isAdmin ? 'admin' : ''}`}>{isAdmin ? '管理員' : '修行者'}</span>
            </p>
          </div>
        </div>
        <button className="text-button" onClick={signOut}>登出</button>
      </header>

      <section className="campaign" aria-labelledby="summer-campaign-title">
        <div className="campaign-decoration" aria-hidden="true">☀</div>
        <div className="campaign-copy">
          <p className="eyebrow">誠字班暑期接龍活動</p>
          <h2 id="summer-campaign-title">暑假來運動囉！</h2>
          <p>
            誠字班號召大家在暑假期間，跟著老師一起「動滋動」！不用上健身房，也不用擔心汗流浹背，
            邀請大家在家優雅地叩首、誦經，讓每一份心力都成為伙食團向前的助力。
          </p>
          <p>
            願伙食團上下同心，向上天祈求新學期撥轉有緣學弟妹參與迎新與崇青社活動，
            並祈願求道、開法會的因緣早日成熟。
          </p>
          <p className="campaign-note">
            即日起至 8/31，邀請大家一同接龍叩首運動。次數不限、量力而為，在家準備軟墊、朝窗外叩首即可。
          </p>
        </div>
        <div className="campaign-goals" aria-label="活動募集目標">
          <div><strong>30,000</strong><span>次叩首</span></div>
          <div><strong>1,000</strong><span>遍彌勒救苦真經</span></div>
        </div>
      </section>

      <section className="totals" aria-label="累計總數">
        <article className="total-card scripture">
          <div className="total-icon">經</div>
          <div><p>全體誦經累計</p><strong>{formatCount(globalTotals.scripture)}</strong><span>遍</span></div>
        </article>
        <article className="total-card prostration">
          <div className="total-icon">禮</div>
          <div><p>全體叩首累計</p><strong>{formatCount(globalTotals.prostration)}</strong><span>次</span></div>
        </article>
      </section>

      <section className="panel add-panel">
        <div className="panel-heading">
          <div><p className="eyebrow">新增紀錄</p><h2>記下今日修持</h2></div>
          <span className="date-chip">{new Date().toLocaleDateString('zh-TW')}</span>
        </div>
        <form className="count-form" onSubmit={addRecord}>
          <label><span>誦經</span><div className="number-field"><input type="number" min="0" step="1" value={scriptureCount} onChange={(e) => setScriptureCount(e.target.value)} placeholder="0" /><em>遍</em></div></label>
          <label><span>叩首</span><div className="number-field"><input type="number" min="0" step="1" value={prostrationCount} onChange={(e) => setProstrationCount(e.target.value)} placeholder="0" /><em>次</em></div></label>
          <button type="submit" className="add-button" disabled={loading}>加入累計</button>
        </form>
        {message && <p className="message">{message}</p>}
      </section>

      <section className="history-section">
        <div className="section-heading">
          <div><p className="eyebrow">歷程</p><h2>{isAdmin ? '所有人的修行紀錄' : '我的修行紀錄'}</h2></div>
          <div className="section-actions">
            {isAdmin && <button className="export-button" onClick={exportForExcel} disabled={loading || records.length === 0}>匯出 Excel</button>}
            <button className="text-button" onClick={() => loadData(session.user.id)} disabled={loading}>重新整理</button>
          </div>
        </div>

        {!loading && records.length === 0 && <div className="empty">尚無紀錄，從今天開始累積。</div>}

        <div className="record-list">
          {records.map((record) => (
            <article className="record-row" key={record.id}>
              <div className="record-info">
                <time>{new Date(record.created_at).toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric' })}</time>
                <span>{new Date(record.created_at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })}</span>
                {isAdmin && <span className="user-name">{profiles[record.user_id] || `${record.user_id.slice(0, 8)}…`}</span>}
              </div>

              {editingId === record.id ? (
                <div className="edit-area">
                  <label>誦經<input type="number" min="0" value={editScripture} onChange={(e) => setEditScripture(e.target.value)} /></label>
                  <label>叩首<input type="number" min="0" value={editProstration} onChange={(e) => setEditProstration(e.target.value)} /></label>
                  <button onClick={() => updateCounts(record.id, editScripture, editProstration)}>儲存</button>
                  <button className="text-button" onClick={() => setEditingId(null)}>取消</button>
                </div>
              ) : (
                <>
                  <div className="count-cell">
                    <span>誦經</span><strong>{formatCount(record.scripture_count)}</strong><small>遍</small>
                    <div className="quick-add">
                      {[1, 10, 100].map((amount) => <button key={amount} onClick={() => addToRecord(record, 'scripture', amount)}>+{amount}</button>)}
                    </div>
                  </div>
                  <div className="count-cell">
                    <span>叩首</span><strong>{formatCount(record.prostration_count)}</strong><small>次</small>
                    <div className="quick-add">
                      {[1, 10, 100].map((amount) => <button key={amount} onClick={() => addToRecord(record, 'prostration', amount)}>+{amount}</button>)}
                    </div>
                  </div>
                  <div className="row-actions">
                    <button className="edit-button" onClick={() => beginEdit(record)}>更改</button>
                    <button className="delete-button" onClick={() => deleteRecord(record)}>刪除</button>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}

export default App
