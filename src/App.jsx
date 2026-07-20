import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import './App.css'

function App() {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [records, setRecords] = useState([])
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)

  const loadData = useCallback(async (userId) => {
    setLoading(true)

    const [profileResult, recordsResult] = await Promise.all([
      supabase.from('profiles').select('display_name, role').eq('id', userId).single(),
      supabase
        .from('records')
        .select('id, user_id, title, content, created_at, updated_at')
        .order('created_at', { ascending: false }),
    ])

    setLoading(false)

    if (profileResult.error) {
      setMessage(`讀取帳號資料失敗：${profileResult.error.message}`)
      return
    }

    if (recordsResult.error) {
      setMessage(`讀取紀錄失敗：${recordsResult.error.message}`)
      return
    }

    setProfile(profileResult.data)
    setRecords(recordsResult.data ?? [])
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })

    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (session?.user) {
      loadData(session.user.id)
    } else {
      setProfile(null)
      setRecords([])
    }
  }, [session, loadData])

  async function signUp(event) {
    event.preventDefault()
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
    setMessage(error ? `註冊失敗：${error.message}` : '註冊成功，請前往信箱確認帳號。')
  }

  async function signIn(event) {
    event.preventDefault()
    setLoading(true)
    setMessage('')

    const { error } = await supabase.auth.signInWithPassword({ email, password })

    setLoading(false)
    setMessage(error ? `登入失敗：${error.message}` : '登入成功！')
  }

  async function signOut() {
    await supabase.auth.signOut()
    setMessage('已登出')
  }

  function resetForm() {
    setTitle('')
    setContent('')
    setEditingId(null)
  }

  async function saveRecord(event) {
    event.preventDefault()
    if (!title.trim()) return

    setLoading(true)
    setMessage('')

    const payload = {
      title: title.trim(),
      content: content.trim(),
      updated_at: new Date().toISOString(),
    }

    const { error } = editingId
      ? await supabase.from('records').update(payload).eq('id', editingId)
      : await supabase.from('records').insert({
          ...payload,
          user_id: session.user.id,
        })

    setLoading(false)

    if (error) {
      setMessage(`儲存失敗：${error.message}`)
      return
    }

    setMessage(editingId ? '紀錄已更新。' : '紀錄已新增。')
    resetForm()
    await loadData(session.user.id)
  }

  function startEditing(record) {
    setEditingId(record.id)
    setTitle(record.title)
    setContent(record.content ?? '')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function deleteRecord(record) {
    if (!window.confirm(`確定刪除「${record.title}」嗎？`)) return

    setLoading(true)
    const { error } = await supabase.from('records').delete().eq('id', record.id)
    setLoading(false)

    if (error) {
      setMessage(`刪除失敗：${error.message}`)
      return
    }

    if (editingId === record.id) resetForm()
    setMessage('紀錄已刪除。')
    await loadData(session.user.id)
  }

  if (!session) {
    return (
      <main className="page centered">
        <section className="card auth-card">
          <h1>共用紀錄網站</h1>
          <p className="muted">註冊或登入後管理自己的紀錄</p>

          <form className="form-stack">
            <label>
              顯示名稱
              <input
                type="text"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                placeholder="你的名稱"
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                required
              />
            </label>
            <label>
              密碼
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="至少 6 個字元"
                minLength="6"
                required
              />
            </label>
            <div className="actions">
              <button type="submit" onClick={signIn} disabled={loading}>登入</button>
              <button type="submit" className="secondary" onClick={signUp} disabled={loading}>註冊</button>
            </div>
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
        <div>
          <h1>共用紀錄網站</h1>
          <p className="muted">
            {profile?.display_name || session.user.email}
            <span className={`badge ${isAdmin ? 'admin' : ''}`}>
              {isAdmin ? '管理員' : '一般使用者'}
            </span>
          </p>
        </div>
        <button className="secondary compact" onClick={signOut}>登出</button>
      </header>

      <section className="card editor-card">
        <h2>{editingId ? '編輯紀錄' : '新增紀錄'}</h2>
        <form className="form-stack" onSubmit={saveRecord}>
          <label>
            標題
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="輸入紀錄標題"
              maxLength="120"
              required
            />
          </label>
          <label>
            內容
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder="輸入紀錄內容"
              rows="5"
            />
          </label>
          <div className="actions form-actions">
            <button type="submit" disabled={loading}>{editingId ? '儲存修改' : '新增紀錄'}</button>
            {editingId && <button type="button" className="secondary" onClick={resetForm}>取消</button>}
          </div>
        </form>
      </section>

      <section className="records-section">
        <div className="section-heading">
          <h2>{isAdmin ? '所有使用者紀錄' : '我的紀錄'}</h2>
          <button className="ghost compact" onClick={() => loadData(session.user.id)} disabled={loading}>重新整理</button>
        </div>

        {message && <p className="message">{message}</p>}
        {!loading && records.length === 0 && <div className="empty">目前還沒有紀錄。</div>}

        <div className="record-grid">
          {records.map((record) => (
            <article className="record-card" key={record.id}>
              <div className="record-meta">
                <time>{new Date(record.created_at).toLocaleString('zh-TW')}</time>
                {isAdmin && <span title={record.user_id}>使用者：{record.user_id.slice(0, 8)}…</span>}
              </div>
              <h3>{record.title}</h3>
              <p>{record.content || '（沒有內容）'}</p>
              <div className="record-actions">
                <button className="ghost compact" onClick={() => startEditing(record)}>編輯</button>
                <button className="danger compact" onClick={() => deleteRecord(record)}>刪除</button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}

export default App
