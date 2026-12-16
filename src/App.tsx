import { useEffect, useMemo, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import {
  BarChart3, Bell, BookOpen, CalendarDays, ChevronLeft, ChevronRight,
  Clock3, Dumbbell, Heart, Moon, Plus, Search, Settings,
  Smartphone, Sun, Utensils, UserRound, Users, Camera, Target,
  X, Check, Pencil, Trash2, Share2, LogOut, Flame,
} from 'lucide-react'
import { trackEvent, trackPageView } from './analytics'
import './App.css'

type Page = 'today' | 'goals' | 'reports' | 'friends' | 'mypage'
type RecordItem = { id: string; title: string; value: string; done: boolean; photo?: string; customFields?: CustomField[] }
type Goal = { id: string; title: string; period: '주간'|'월간'|'연간'; due: string; progress: number; cycles: string[]; description: string }
type CustomField = { type: 'number'|'time'|'text'|'check'|'photo'|'score'; label: string }
type CustomCategory = { id: string; name: string; emoji: string; description: string; fields: CustomField[] }

const habitSeed = [
  { id: 'sleep', title: '취침 시간', emoji: '🌙', icon: Moon, color: '#9C8DE8', type: 'time' },
  { id: 'wake', title: '기상 시간', emoji: '🌞', icon: Sun, color: '#F4B85B', type: 'time' },
  { id: 'read', title: '독서 시간', emoji: '📖', icon: BookOpen, color: '#78BDA7', type: 'duration' },
  { id: 'study', title: '공부 시간', emoji: '✏️', icon: Clock3, color: '#EB9AB3', type: 'duration' },
  { id: 'exercise', title: '운동 시간', emoji: '🏃', icon: Dumbbell, color: '#79A6E8', type: 'duration' },
  { id: 'meal', title: '식단', emoji: '🥗', icon: Utensils, color: '#E5A57A', type: 'text' },
  { id: 'phone', title: '스마트폰 사용 시간', emoji: '📱', icon: Smartphone, color: '#9DA2AE', type: 'duration' },
] as const

const navItems = [
  { id: 'today' as Page, label: '오늘의 기록', icon: CalendarDays },
  { id: 'friends' as Page, label: '친구', icon: Users },
  { id: 'reports' as Page, label: '리포트', icon: BarChart3 },
  { id: 'goals' as Page, label: '목표 관리', icon: Target },
  { id: 'mypage' as Page, label: '마이페이지', icon: UserRound },
]

function localDate(date = new Date()) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatKorean(date: Date) {
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(date)
}

function App() {
  const [page, setPage] = useState<Page>('today')
  const [authLoading, setAuthLoading] = useState(true)
  const [authenticated, setAuthenticated] = useState(false)
  const [authUser, setAuthUser] = useState<{ nickname: string } | null>(null)
  const [selectedDate, setSelectedDate] = useState(localDate())
  const [records, setRecords] = useState<Record<string, RecordItem[]>>(() => {
    try { return JSON.parse(localStorage.getItem('dayup.records') || '{}') } catch { return {} }
  })
  const [goals, setGoals] = useState<Goal[]>(() => {
    try { return JSON.parse(localStorage.getItem('dayup.goals') || '[]') } catch { return [] }
  })
  const [customCategories, setCustomCategories] = useState<CustomCategory[]>(() => {
    try { return JSON.parse(localStorage.getItem('dayup.customCategories') || '[]') } catch { return [] }
  })
  const [categoryModal, setCategoryModal] = useState(false)
  const [editingCategory, setEditingCategory] = useState<CustomCategory | null>(null)
  const [editing, setEditing] = useState<RecordItem | null>(null)
  const [goalModal, setGoalModal] = useState(false)
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null)
  const [goalFilter, setGoalFilter] = useState('전체 목표')

  useEffect(() => localStorage.setItem('dayup.records', JSON.stringify(records)), [records])
  useEffect(() => localStorage.setItem('dayup.goals', JSON.stringify(goals)), [goals])
  useEffect(() => localStorage.setItem('dayup.customCategories', JSON.stringify(customCategories)), [customCategories])

  useEffect(() => {
    fetch('/api/me', { credentials: 'include' })
      .then(async (response) => {
        if (!response.ok) throw new Error('unauthorized')
        const user = await response.json() as { nickname: string }
        setAuthUser(user)
        setAuthenticated(true)
        fetch('/api/me/custom-categories', { credentials: 'include' })
          .then(async (categoryResponse) => {
            if (!categoryResponse.ok) return
            const categories = await categoryResponse.json() as CustomCategory[]
            if (Array.isArray(categories) && categories.length > 0) setCustomCategories(categories)
          })
          .catch(() => undefined)
      })
      .catch(() => setAuthenticated(false))
      .finally(() => setAuthLoading(false))
  }, [])

  useEffect(() => {
    if (!authLoading) trackPageView(authenticated ? page : 'auth')
  }, [authLoading, authenticated, page])

  useEffect(() => {
    if (!authLoading && authenticated && page === 'reports') trackEvent('report_viewed')
  }, [authLoading, authenticated, page])

  const dayRecords = records[selectedDate] || []
  const completed = dayRecords.filter((r) => r.done).length
  const rate = Math.round((completed / habitSeed.length) * 100)
  const dateObj = new Date(`${selectedDate}T12:00:00`)

  const moveDate = (amount: number) => {
    const next = new Date(`${selectedDate}T12:00:00`)
    next.setDate(next.getDate() + amount)
    setSelectedDate(localDate(next))
  }

  const saveRecord = (item: RecordItem) => {
    const previousRecord = (records[selectedDate] || []).find((record) => record.id === item.id)
    trackEvent('daily_record_saved')
    if (item.photo && !previousRecord?.photo) trackEvent('record_photo_added')
    if (item.id.startsWith('custom:')) trackEvent('custom_record_saved')
    setRecords((current) => {
      const currentDay = current[selectedDate] || []
      const exists = currentDay.some((r) => r.id === item.id)
      const nextDay = exists ? currentDay.map((r) => r.id === item.id ? item : r) : [...currentDay, item]
      return { ...current, [selectedDate]: nextDay }
    })
    fetch(`/api/me/records/${selectedDate}/${item.id}`, {
      method: 'PUT',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: item.value, done: item.done, photo_url: item.photo || null }),
    }).catch(() => undefined)
    if (item.id.startsWith('custom:')) {
      fetch(`/api/me/custom-records/${selectedDate}/${item.id.slice('custom:'.length)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values_json: item.value, photo_url: item.photo || null }),
      }).catch(() => undefined)
    }
    setEditing(null)
  }

  const saveGoal = (goal: Goal) => {
    if (!editingGoal) trackEvent('goal_created')
    if (editingGoal && editingGoal.progress < 100 && goal.progress >= 100) trackEvent('goal_completed')
    setGoals((current) => editingGoal ? current.map((g) => g.id === goal.id ? goal : g) : [...current, goal])
    fetch(editingGoal ? `/api/me/goals/${goal.id}` : '/api/me/goals', {
      method: editingGoal ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingGoal ? {
        title: goal.title,
        description: goal.description,
        period: goal.period,
        due_date: goal.due,
        progress: goal.progress,
      } : {
        title: goal.title,
        description: goal.description,
        period: goal.period,
        start_date: localDate(),
        due_date: goal.due,
        report_cycles: goal.cycles,
      }),
    }).catch(() => undefined)
    setGoalModal(false)
    setEditingGoal(null)
  }

  const deleteGoal = (id: string) => {
    setGoals((current) => current.filter((g) => g.id !== id))
    fetch(`/api/me/goals/${id}`, { method: 'DELETE', credentials: 'include' }).catch(() => undefined)
  }

  const saveCategory = (category: CustomCategory) => {
    if (!editingCategory) trackEvent('custom_record_category_created')
    setCustomCategories((current) => editingCategory
      ? current.map((item) => item.id === category.id ? category : item)
      : [...current, category])
    fetch(editingCategory ? `/api/me/custom-categories/${category.id}` : '/api/me/custom-categories', {
      method: editingCategory ? 'PATCH' : 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(category),
    }).catch(() => undefined)
    setCategoryModal(false)
    setEditingCategory(null)
  }

  const deleteCategory = (id: string) => {
    setCustomCategories((current) => current.filter((item) => item.id !== id))
    setRecords((current) => {
      const next = { ...current }
      Object.keys(next).forEach((date) => {
        next[date] = next[date].filter((item) => item.id !== `custom:${id}`)
      })
      return next
    })
    fetch(`/api/me/custom-categories/${id}`, { method: 'DELETE', credentials: 'include' }).catch(() => undefined)
  }

  const visibleGoals = useMemo(() => {
    if (goalFilter === '전체 목표') return goals
    if (goalFilter === '진행 중') return goals.filter((g) => g.progress < 100)
    if (goalFilter === '완료') return goals.filter((g) => g.progress >= 100)
    return goals.filter((g) => g.period === goalFilter.replace(' 목표', ''))
  }, [goals, goalFilter])

  if (authLoading) return <div className="auth-loading">DAYUP</div>
  if (!authenticated) return <AuthScreen onAuthenticated={(user) => { setAuthUser(user); setAuthenticated(true) }} />

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setPage('today')} aria-label="DayUp 홈">
          <span>DAYUP</span><small>day up.</small>
        </button>
        <nav className="side-nav">
          {navItems.map((item) => (
            <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => setPage(item.id)}>
              <item.icon size={20} strokeWidth={1.8} /><span>{item.label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="cheer-card"><span>✨</span><p>작은 습관이 모여<br /><strong>멋진 하루가 돼요!</strong></p></div>
          <button className="profile-mini" onClick={() => setPage('mypage')}>
            <span className="avatar"><UserRound size={20} /></span>
            <span><strong>{authUser?.nickname || 'DayUp 회원'}</strong><small>나의 성장 기록</small></span>
          </button>
        </div>
      </aside>

      <main>
        <header className="topbar">
          <div className="mobile-brand">DAYUP</div>
          <div className="today-date"><CalendarDays size={17} />{formatKorean(new Date())}</div>
          <div className="top-actions">
            <button className="invite-btn" onClick={() => {
              navigator.clipboard?.writeText(`${location.origin}/invite/dayup`)
              trackEvent('friend_invite_link_copied')
            }}>
              <Users size={17} />친구 초대
            </button>
            <button className="icon-btn" aria-label="알림"><Bell size={19} /></button>
            <button className="avatar-button" onClick={() => setPage('mypage')} aria-label="마이페이지"><UserRound size={19} /></button>
          </div>
        </header>

        <div className="content">
          {page === 'today' && (
            <TodayPage
              selectedDate={selectedDate} dayRecords={dayRecords}
              completed={completed} rate={rate} moveDate={moveDate}
              setSelectedDate={setSelectedDate} setEditing={setEditing}
              customCategories={customCategories}
              openCategory={() => { setEditingCategory(null); setCategoryModal(true) }}
              editCategory={(category) => { setEditingCategory(category); setCategoryModal(true) }}
              deleteCategory={deleteCategory}
            />
          )}
          {page === 'goals' && (
            <GoalsPage
              goals={visibleGoals} filter={goalFilter} setFilter={setGoalFilter}
              openCreate={() => { setEditingGoal(null); setGoalModal(true) }}
              openEdit={(goal) => { setEditingGoal(goal); setGoalModal(true) }}
              deleteGoal={deleteGoal}
            />
          )}
          {page === 'reports' && <ReportsPage goals={goals} records={records} />}
          {page === 'friends' && <FriendsPage myRecords={records} />}
          {page === 'mypage' && <MyPage goals={goals} recordCount={Object.values(records).flat().filter((r) => r.done).length} />}
        </div>
      </main>

      <nav className="mobile-nav">
        {navItems.map((item) => (
          <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => setPage(item.id)}>
            <item.icon size={20} /><span>{item.label}</span>
          </button>
        ))}
      </nav>

      {editing && <RecordModal item={editing} dateLabel={formatKorean(dateObj)} onClose={() => setEditing(null)} onSave={saveRecord} />}
      {goalModal && <GoalModal goal={editingGoal} onClose={() => { setGoalModal(false); setEditingGoal(null) }} onSave={saveGoal} />}
      {categoryModal && <CategoryModal category={editingCategory} onClose={() => { setCategoryModal(false); setEditingCategory(null) }} onSave={saveCategory} />}
    </div>
  )
}

function AuthScreen({ onAuthenticated }: { onAuthenticated: (user: { nickname: string }) => void }) {
  const [mode, setMode] = useState<'login'|'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/signup'
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, ...(mode === 'signup' ? { nickname } : {}) }),
      })
      const data = await response.json() as { nickname?: string; error?: string }
      if (!response.ok) throw new Error(data.error || '처리할 수 없습니다.')
      if (mode === 'signup') {
        const login = await fetch('/api/auth/login', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        })
        if (!login.ok) throw new Error('가입은 완료됐지만 로그인에 실패했습니다.')
      }
      trackEvent(mode === 'signup' ? 'sign_up' : 'login')
      onAuthenticated({ nickname: nickname || data.nickname || 'DayUp 회원' })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : '처리할 수 없습니다.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <section className="auth-hero">
        <div className="brand auth-brand"><span>DAYUP</span><small>day up.</small></div>
        <div><p className="eyebrow">YOUR DAILY JOURNAL</p><h1>오늘도 갓생 살기!</h1><p>작은 기록이 모여 더 나은 내가 돼요.</p></div>
      </section>
      <section className="auth-card">
        <div className="auth-tabs"><button className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>로그인</button><button className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>회원가입</button></div>
        <form onSubmit={submit}>
          {mode === 'signup' && <label className="field">닉네임<input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="DayUp 닉네임" required /></label>}
          <label className="field">이메일<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hello@dayup.app" required /></label>
          <label className="field">비밀번호<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8자 이상" minLength={8} required /></label>
          {error && <p className="auth-error">{error}</p>}
          <button className="primary-btn auth-submit" disabled={loading}>{loading ? '처리 중...' : mode === 'login' ? '로그인' : '회원가입'}</button>
        </form>
      </section>
    </div>
  )
}

function TodayPage({ selectedDate, dayRecords, completed, rate, moveDate, setSelectedDate, setEditing, customCategories, openCategory, editCategory, deleteCategory }: {
  selectedDate: string; dayRecords: RecordItem[]; completed: number; rate: number;
  moveDate: (amount: number) => void; setSelectedDate: (date: string) => void;
  setEditing: (item: RecordItem) => void;
  customCategories: CustomCategory[]; openCategory: () => void;
  editCategory: (category: CustomCategory) => void; deleteCategory: (id: string) => void;
}) {
  return (
    <>
      <section className="greeting">
        <div className="greeting-copy">
          <p className="eyebrow">YOUR DAILY JOURNAL</p>
          <h1>오늘도 갓생 살기!</h1>
          <p>작은 기록이 모여 더 나은 내가 돼요. 오늘도 함께해요!</p>
        </div>
      </section>

      <section className="progress-card">
        <div className="achievement-flame" aria-hidden="true">
          <Flame size={22} strokeWidth={2} color="#8B6CE8" fill="#8B6CE8" />
        </div>
        <div className="achievement-copy">
          <div className="achievement-title">
            <strong>오늘의 달성률</strong>
            <span>매일 조금씩, 꾸준히!</span>
          </div>
          <small>{completed} / {habitSeed.length} 기록 완료</small>
        </div>
        <div className="achievement-track" aria-label={`달성률 ${rate}%`}>
          <span style={{ width: `${rate}%` }} />
        </div>
        <strong className="achievement-percent">{rate}%</strong>
      </section>

      <section className="record-heading">
        <h2>오늘의 생활 기록</h2>
        <div className="date-picker">
          <button onClick={() => moveDate(-1)} aria-label="이전 날짜"><ChevronLeft size={18} /></button>
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} />
          <button onClick={() => moveDate(1)} aria-label="다음 날짜"><ChevronRight size={18} /></button>
        </div>
      </section>

      <section className="record-grid">
        {habitSeed.map((habit) => {
          const saved = dayRecords.find((r) => r.id === habit.id)
          return (
            <article className={`record-card ${saved?.done ? 'done' : ''}`} key={habit.id}>
              <div className="record-card-top">
                <span className="habit-icon" data-habit={habit.id}>
                  <span className="habit-emoji">{habit.emoji}</span>
                </span>
                <span className={`status ${saved?.done ? 'complete' : ''}`}>{saved?.done ? <><Check size={13} /> 기록 완료</> : '기록 전'}</span>
              </div>
              <div className="record-content">
                <h3>{habit.title}</h3>
                {saved?.done ? (
                  <p className="record-preview completed">{saved.value || '오늘의 기록을 완료했어요!'}</p>
                ) : (
                  <p className="record-preview">오늘의 기록을 남겨볼까요?</p>
                )}
                {saved?.photo ? (
                  <img className="record-photo-preview" src={saved.photo} alt={`${habit.title} 기록 사진`} />
                ) : (
                  <p className="photo-note">사진은 선택 사항이에요.</p>
                )}
              </div>
              <div className="record-actions">
                <button onClick={() => setEditing({ id: habit.id, title: habit.title, value: saved?.value || '', done: saved?.done || false })}>
                  <span aria-hidden="true">+</span>{saved?.done ? '기록 수정' : '기록하기'}
                </button>
                <button type="button" title="사진 추가" onClick={() => setEditing({ id: habit.id, title: habit.title, value: saved?.value || '', done: saved?.done || false, photo: saved?.photo })}>
                  <Camera size={12} /><span>사진 추가</span>
                </button>
              </div>
            </article>
          )
        })}
        {customCategories.map((category) => {
          const id = `custom:${category.id}`
          const saved = dayRecords.find((item) => item.id === id)
          let preview = saved?.done ? '오늘의 기록을 완료했어요!' : '오늘의 기록을 남겨볼까요?'
          if (saved?.done && saved.value) {
            try {
              const values = JSON.parse(saved.value) as Record<string, string>
              preview = Object.values(values).filter(Boolean).join(' · ')
            } catch {
              preview = saved.value
            }
          }
          return (
            <article className={`record-card custom-record-card ${saved?.done ? 'done' : ''}`} key={category.id}>
              <div className="record-card-top">
                <span className="habit-icon custom-habit-icon"><span className="habit-emoji">{category.emoji || '✨'}</span></span>
                <span className={`status ${saved?.done ? 'complete' : ''}`}>{saved?.done ? <><Check size={13} /> 기록 완료</> : '기록 전'}</span>
                <div className="custom-card-actions">
                  <button onClick={() => editCategory(category)} aria-label="카테고리 수정"><Pencil size={13} /></button>
                  <button onClick={() => deleteCategory(category.id)} aria-label="카테고리 삭제"><Trash2 size={13} /></button>
                </div>
              </div>
              <div className="record-content">
                <h3>{category.name}</h3>
                <p className="record-preview completed">{preview}</p>
                {category.description && <p className="custom-description">{category.description}</p>}
                {saved?.photo
                  ? <img className="record-photo-preview" src={saved.photo} alt={`${category.name} 기록 사진`} />
                  : <p className="photo-note">사진은 선택 사항이에요.</p>}
              </div>
              <div className="record-actions">
                <button onClick={() => setEditing({
                  id,
                  title: category.name,
                  value: saved?.value || '',
                  done: saved?.done || false,
                  photo: saved?.photo,
                  customFields: category.fields,
                })}>
                  <span aria-hidden="true">+</span>{saved?.done ? '기록 수정' : '기록하기'}
                </button>
                <button type="button" title="사진 추가" onClick={() => setEditing({
                  id,
                  title: category.name,
                  value: saved?.value || '',
                  done: saved?.done || false,
                  photo: saved?.photo,
                  customFields: category.fields,
                })}>
                  <Camera size={12} /><span>사진 추가</span>
                </button>
              </div>
            </article>
          )
        })}
        <button className="add-record-card" onClick={openCategory} type="button">
          <span className="add-record-plus"><Plus size={28} /></span>
          <strong>새 기록 추가</strong>
          <span>나만의 기록 카테고리를 만들어 보세요!</span>
        </button>
      </section>
    </>
  )
}

function RecordModal({ item, dateLabel, onClose, onSave }: { item: RecordItem; dateLabel: string; onClose: () => void; onSave: (item: RecordItem) => void }) {
  const [value, setValue] = useState(item.value)
  const [photo, setPhoto] = useState(item.photo || '')
  const [customValues, setCustomValues] = useState<Record<string, string>>(() => {
    if (!item.customFields) return {}
    try { return JSON.parse(item.value || '{}') as Record<string, string> } catch { return {} }
  })
  const isTime = item.id === 'sleep' || item.id === 'wake'
  const customFieldKey = (field: CustomField, index: number) => `${field.type}-${index}`
  const handlePhoto = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setPhoto(String(reader.result || ''))
    reader.readAsDataURL(file)
  }
  const customComplete = item.customFields?.every((field, index) => {
    if (field.type === 'check') return true
    return Boolean(customValues[customFieldKey(field, index)]?.trim())
  })
  const canSave = item.customFields ? customComplete : Boolean(value.trim())
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head"><div><span className="modal-date">{dateLabel}</span><h2>{item.title} 기록</h2></div><button onClick={onClose}><X size={20} /></button></div>
        {item.customFields ? (
          <div className="custom-fields">
            {item.customFields.map((field, index) => {
              const key = customFieldKey(field, index)
              if (field.type === 'check') {
                return <label className="custom-check" key={key}><input type="checkbox" checked={customValues[key] === '완료'} onChange={(e) => setCustomValues((current) => ({ ...current, [key]: e.target.checked ? '완료' : '' }))} /><span>{field.label}</span></label>
              }
              if (field.type === 'time') {
                return <label className="field" key={key}>{field.label}<input type="time" value={customValues[key] || ''} onChange={(e) => setCustomValues((current) => ({ ...current, [key]: e.target.value }))} /></label>
              }
              if (field.type === 'text') {
                return <label className="field" key={key}>{field.label}<textarea rows={3} value={customValues[key] || ''} onChange={(e) => setCustomValues((current) => ({ ...current, [key]: e.target.value }))} /></label>
              }
              if (field.type === 'photo') {
                return <label className="photo-upload" key={key}><Camera size={18} />{field.label}<input type="file" accept="image/*" hidden onChange={handlePhoto} /></label>
              }
              return <label className="field" key={key}>{field.label}<input type={field.type === 'score' ? 'number' : 'number'} min={0} max={field.type === 'score' ? 5 : undefined} value={customValues[key] || ''} onChange={(e) => setCustomValues((current) => ({ ...current, [key]: e.target.value }))} placeholder={field.type === 'score' ? '0~5점' : '숫자를 입력하세요'} /></label>
            })}
          </div>
        ) : isTime ? (
          <label className="field">시간을 선택하세요<input type="time" value={value} onChange={(e) => setValue(e.target.value)} /></label>
        ) : item.id === 'meal' ? (
          <label className="field">오늘 먹은 음식을 기록하세요<textarea rows={5} value={value} onChange={(e) => setValue(e.target.value)} placeholder="예: 아침엔 토스트와 과일을 먹었어요." /></label>
        ) : (
          <label className="field">기록 값을 입력하세요<input type="text" value={value} onChange={(e) => setValue(e.target.value)} placeholder="예: 60분" /></label>
        )}
        {!item.customFields && <label className="photo-upload"><Camera size={18} />사진 추가하기<input type="file" accept="image/*" hidden onChange={handlePhoto} /></label>}
        {photo && <img className="modal-photo-preview" src={photo} alt="첨부 사진 미리보기" />}
        <button className="primary-btn" disabled={!canSave} onClick={() => onSave({
          ...item,
          value: item.customFields ? JSON.stringify(customValues) : value.trim(),
          photo: photo || undefined,
          done: true,
        })}>기록 완료</button>
      </div>
    </div>
  )
}

function CategoryModal({ category, onClose, onSave }: { category: CustomCategory|null; onClose: () => void; onSave: (category: CustomCategory) => void }) {
  const [name, setName] = useState(category?.name || '')
  const [emoji, setEmoji] = useState(category?.emoji || '✨')
  const [description, setDescription] = useState(category?.description || '')
  const [fields, setFields] = useState<CustomField[]>(category?.fields || [])
  const options: Array<{ type: CustomField['type']; label: string }> = [
    { type: 'number', label: '숫자' },
    { type: 'time', label: '시간' },
    { type: 'text', label: '텍스트' },
    { type: 'check', label: '체크리스트' },
    { type: 'photo', label: '사진' },
    { type: 'score', label: '점수' },
  ]
  const toggleField = (option: { type: CustomField['type']; label: string }) => {
    setFields((current) => current.some((field) => field.type === option.type)
      ? current.filter((field) => field.type !== option.type)
      : [...current, { type: option.type, label: option.label }])
  }
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal category-modal" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <div><span className="modal-date">CUSTOM RECORD</span><h2>{category ? '카테고리 수정' : '새 기록 카테고리'}</h2></div>
          <button onClick={onClose}><X size={20} /></button>
        </div>
        <label className="field">카테고리 이름<input value={name} onChange={(event) => setName(event.target.value)} placeholder="예: 물 마시기" /></label>
        <label className="field">이모티콘 또는 직접 입력<div className="emoji-picker">
          {['✨','💧','💊','📚','🎸','🚶','🌿','☕','🎯','😊'].map((item) => (
            <button type="button" className={emoji === item ? 'active' : ''} key={item} onClick={() => setEmoji(item)}>{item}</button>
          ))}
          <input className="emoji-input" value={emoji} onChange={(event) => setEmoji(event.target.value)} aria-label="이모티콘 직접 입력" />
        </div></label>
        <label className="field">설명 (선택 사항)<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="카테고리에 대한 간단한 설명" /></label>
        <fieldset className="record-form-options">
          <legend>기록 형태 <span>여러 개를 함께 선택할 수 있어요</span></legend>
          <div>
            {options.map((option) => (
              <label key={option.type} className={fields.some((field) => field.type === option.type) ? 'active' : ''}>
                <input type="checkbox" checked={fields.some((field) => field.type === option.type)} onChange={() => toggleField(option)} />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>
        <button className="primary-btn" disabled={!name.trim() || fields.length === 0} onClick={() => onSave({
          id: category?.id || `category-${crypto.randomUUID()}`,
          name: name.trim(),
          emoji: emoji.trim() || '✨',
          description: description.trim(),
          fields,
        })}>{category ? '카테고리 수정하기' : '카테고리 저장하기'}</button>
      </div>
    </div>
  )
}

function GoalsPage({ goals, filter, setFilter, openCreate, openEdit, deleteGoal }: {
  goals: Goal[]; filter: string; setFilter: (filter: string) => void; openCreate: () => void;
  openEdit: (goal: Goal) => void; deleteGoal: (id: string) => void;
}) {
  const filters = ['전체 목표', '주간 목표', '월간 목표', '연간 목표', '진행 중', '완료']
  return (
    <>
      <section className="page-heading"><div><p className="eyebrow">MY GOALS</p><h1>목표 관리 <span>🎯</span></h1></div><button className="primary-btn compact" onClick={openCreate}><Plus size={18} />목표 추가</button></section>
      <div className="filter-row">{filters.map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}</button>)}</div>
      {goals.length === 0 ? (
        <div className="empty-state"><span><Target size={30} /></span><h2>첫 목표를 만들어보세요</h2><p>작은 목표도 괜찮아요. 꾸준한 하루가 성장의 시작입니다.</p><button className="primary-btn compact" onClick={openCreate}><Plus size={18} />목표 만들기</button></div>
      ) : (
        <div className="goal-grid">{goals.map((goal) => (
          <article className="goal-card" key={goal.id}>
            <div className="goal-card-head"><span className="period-badge">{goal.period} 목표</span><div><button onClick={() => openEdit(goal)} aria-label="목표 수정"><Pencil size={16} /></button><button onClick={() => deleteGoal(goal.id)} aria-label="목표 삭제"><Trash2 size={16} /></button></div></div>
            <h2>{goal.title}</h2><p>{goal.description || '목표 설명이 없습니다.'}</p>
            <div className="goal-meta"><span>달성 기한</span><strong>{goal.due}</strong></div>
            <div className="goal-progress-label"><span>진행률</span><strong>{goal.progress}%</strong></div>
            <div className="progress-bar"><span style={{ width: `${goal.progress}%` }} /></div>
          </article>
        ))}</div>
      )}
    </>
  )
}

function GoalModal({ goal, onClose, onSave }: { goal: Goal | null; onClose: () => void; onSave: (goal: Goal) => void }) {
  const [title, setTitle] = useState(goal?.title || '')
  const [description, setDescription] = useState(goal?.description || '')
  const [period, setPeriod] = useState<'주간'|'월간'|'연간'>(goal?.period || '월간')
  const [due, setDue] = useState(goal?.due || localDate())
  const [cycles, setCycles] = useState<string[]>(goal?.cycles || [])
  const toggleCycle = (cycle: string) => setCycles((current) => current.includes(cycle) ? current.filter((c) => c !== cycle) : [...current, cycle])
  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal goal-modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head"><div><span className="modal-date">GOAL SETTING</span><h2>{goal ? '목표 수정' : '새 목표 만들기'}</h2></div><button onClick={onClose}><X size={20} /></button></div>
        <label className="field">목표 제목<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 한 달에 책 한 권 읽기" /></label>
        <label className="field">목표 상세 설명<textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
        <div className="field-grid"><label className="field">목표 기간<select value={period} onChange={(e) => setPeriod(e.target.value as typeof period)}><option>주간</option><option>월간</option><option>연간</option></select></label><label className="field">달성 기한<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label></div>
        <fieldset className="cycles"><legend>리포트 주기</legend>{['주간','월간','연간'].map((cycle) => <label key={cycle}><input type="checkbox" checked={cycles.includes(cycle)} onChange={() => toggleCycle(cycle)} />{cycle} 리포트</label>)}</fieldset>
        <button className="primary-btn" disabled={!title.trim()} onClick={() => onSave({ id: goal?.id || crypto.randomUUID(), title: title.trim(), description: description.trim(), period, due, progress: goal?.progress || 0, cycles })}>{goal ? '목표 수정하기' : '목표 만들기'}</button>
      </div>
    </div>
  )
}

function ReportsPage({ goals, records }: { goals: Goal[]; records: Record<string, RecordItem[]> }) {
  const [type, setType] = useState<'주간'|'월간'|'연간'>('주간')
  const completed = goals.filter((goal) => goal.progress >= 100).length
  const average = goals.length ? Math.round(goals.reduce((sum, goal) => sum + goal.progress, 0) / goals.length) : 0
  const recordCount = Object.values(records).flat().filter((record) => record.done).length
  const habits = habitSeed.map((habit) => ({
    title: habit.title,
    count: Object.values(records).flat().filter((record) => record.id === habit.id && record.done).length,
  })).sort((a, b) => b.count - a.count)

  return (
    <>
      <section className="page-heading"><div><p className="eyebrow">MY {type.toUpperCase()} REPORT</p><h1>{type} 성취 리포트 <span>🏆</span></h1></div><button className="share-button"><Share2 size={17} />공유 이미지 만들기</button></section>
      <div className="filter-row report-tabs">{(['주간','월간','연간'] as const).map((item) => <button key={item} className={type === item ? 'active' : ''} onClick={() => setType(item)}>{item}</button>)}</div>
      <section className="report-cards">
        <article><span>전체 목표 달성률</span><strong>{average}<small>%</small></strong></article>
        <article><span>완료한 목표</span><strong>{completed}<small> / {goals.length}</small></strong></article>
        <article><span>생활 기록 횟수</span><strong>{recordCount}<small>회</small></strong></article>
      </section>
      {goals.length === 0 ? (
        <div className="empty-state report-empty"><span><BarChart3 size={30} /></span><h2>아직 리포트 데이터가 없어요</h2><p>목표를 만들고 생활 기록을 추가하면 이곳에서 성취를 확인할 수 있어요.</p></div>
      ) : (
        <section className="report-panel">
          <h2>목표별 진행 상황</h2>
          {goals.map((goal) => <div className="report-goal" key={goal.id}><div><strong>{goal.title}</strong><span>{goal.progress}%</span></div><div className="progress-bar"><span style={{ width: `${goal.progress}%` }} /></div></div>)}
        </section>
      )}
      <section className="report-panel habits-panel">
        <h2>생활 습관 실천 통계</h2>
        {recordCount === 0 ? <p className="no-data">기록 없음</p> : habits.map((habit) => <div className="habit-stat" key={habit.title}><span>{habit.title}</span><strong>{habit.count}회</strong></div>)}
      </section>
    </>
  )
}

function FriendsPage({ myRecords }: { myRecords: Record<string, RecordItem[]> }) {
  const [copied, setCopied] = useState(false)
  const [friendAdded, setFriendAdded] = useState(() => localStorage.getItem('dayup.testFriendAdded') === 'true')
  const [selectedFriend, setSelectedFriend] = useState(friendAdded)
  const [reactions, setReactions] = useState<Record<string, string[]>>(() => {
    try { return JSON.parse(localStorage.getItem('dayup.friendReactions') || '{}') } catch { return {} }
  })
  const [comments, setComments] = useState<Array<{ id:string; text:string }>>(() => {
    try { return JSON.parse(localStorage.getItem('dayup.friendComments') || '[]') } catch { return [] }
  })
  const [commentText, setCommentText] = useState('')
  const testRecords = [
    { id:'sleep', emoji:'🌙', title:'취침 시간', value:'오후 11시' },
    { id:'wake', emoji:'🌞', title:'기상 시간', value:'오전 7시' },
    { id:'read', emoji:'📖', title:'독서 시간', value:'40분' },
    { id:'study', emoji:'✏️', title:'공부 시간', value:'3시간' },
    { id:'exercise', emoji:'🏃', title:'운동 시간', value:'30분' },
    { id:'meal', emoji:'🥗', title:'식단', value:'샐러드와 건강식' },
    { id:'phone', emoji:'📱', title:'스마트폰 사용 시간', value:'2시간' },
  ]
  useEffect(() => localStorage.setItem('dayup.friendReactions', JSON.stringify(reactions)), [reactions])
  useEffect(() => localStorage.setItem('dayup.friendComments', JSON.stringify(comments)), [comments])

  const copyInvite = async () => {
    await navigator.clipboard?.writeText(`${location.origin}/invite/test-minji`)
    trackEvent('friend_invite_link_copied')
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  const acceptTestFriend = () => {
    localStorage.setItem('dayup.testFriendAdded', 'true')
    setFriendAdded(true)
    setSelectedFriend(true)
  }
  const removeTestFriend = () => {
    localStorage.removeItem('dayup.testFriendAdded')
    setFriendAdded(false)
    setSelectedFriend(false)
  }
  const toggleReaction = (recordId: string, emoji: string) => {
    if (!(reactions[recordId] || []).includes(emoji)) trackEvent('friend_record_reaction_added')
    setReactions((current) => {
      const currentEmojis = current[recordId] || []
      return { ...current, [recordId]: currentEmojis.includes(emoji) ? currentEmojis.filter((item) => item !== emoji) : [...currentEmojis, emoji] }
    })
  }
  const addComment = () => {
    const text = commentText.trim()
    if (!text) return
    setComments((current) => [...current, { id: crypto.randomUUID(), text }])
    trackEvent('friend_record_comment_added')
    setCommentText('')
  }
  const todayKey = localDate()
  const myToday = myRecords[todayKey] || []
  const myDone = myToday.filter((item) => item.done).length
  const myRate = Math.round((myDone / habitSeed.length) * 100)

  return (
    <>
      <section className="page-heading"><div><p className="eyebrow">WITH FRIENDS</p><h1>친구 <span>💗</span></h1></div><button className="primary-btn compact" onClick={copyInvite}>{copied ? <Check size={18} /> : <Plus size={18} />}{copied ? '링크 복사됨' : '초대 링크 복사'}</button></section>
      <section className="invite-card">
        <div className="invite-illustration"><Heart size={32} /></div>
        <div><h2>함께라서 더 즐거운 성장</h2><p>초대 링크를 복사하거나 테스트 친구 수락을 시뮬레이션할 수 있어요.</p></div>
        {!friendAdded && <button onClick={acceptTestFriend}><Users size={16} />테스트 친구 수락</button>}
        {friendAdded && <button onClick={removeTestFriend}>친구 연결 해제</button>}
      </section>
      <div className="friends-toolbar"><h2>내 친구 <span>{friendAdded ? '1' : '0'}</span></h2><label><Search size={16} /><input placeholder="친구 검색" /></label></div>
      {!friendAdded ? (
        <div className="empty-state friends-empty"><span><Users size={28} /></span><h2>아직 초대한 친구가 없어요</h2><p>가까운 사람에게 링크를 보내거나 테스트 친구를 수락해보세요.</p></div>
      ) : (
        <>
          <button className={`test-friend-row ${selectedFriend ? 'active' : ''}`} onClick={() => {
            setSelectedFriend(true)
            trackEvent('friend_records_viewed')
          }}>
            <span className="friend-avatar">🌱</span>
            <span className="friend-info"><strong>민지 <small>테스트 친구</small></strong><em>오늘도 함께 성장 중이에요 ✨</em></span>
            <span className="friend-status">친구 수락됨</span>
          </button>
          {selectedFriend && (
            <div className="friend-detail">
              <section className="friend-profile">
                <span className="friend-avatar large">🌱</span>
                <div><span className="test-label">테스트 데이터</span><h2>민지</h2><p>작은 습관을 모아보는 중이에요 🌷</p></div>
              </section>
              <section className="friend-compare">
                <div><span>나의 오늘 기록</span><strong>{myDone} / {habitSeed.length}</strong><small>{myRate}% 달성</small></div>
                <span className="compare-heart">💗</span>
                <div><span>민지의 오늘 기록</span><strong>7 / 7</strong><small>100% 달성</small></div>
              </section>
              <section className="friend-record-grid">
                {testRecords.map((record) => (
                  <article className="friend-record-card" key={record.id}>
                    <div><span className="friend-record-emoji">{record.emoji}</span><div><h3>{record.title}</h3><p>{record.value}</p></div></div>
                    <div className="friend-reactions">
                      {['❤️','😊','💪'].map((emoji) => (
                        <button key={emoji} className={(reactions[record.id] || []).includes(emoji) ? 'active' : ''} onClick={() => toggleReaction(record.id, emoji)}>{emoji}{(reactions[record.id] || []).includes(emoji) ? ' 1' : ''}</button>
                      ))}
                    </div>
                  </article>
                ))}
              </section>
              <section className="friend-comments">
                <h2>응원 댓글</h2>
                {comments.length === 0 && <p className="comment-empty">민지의 기록에 따뜻한 말을 남겨보세요.</p>}
                {comments.map((comment) => (
                  <div className="comment-row" key={comment.id}><span>나</span><p>{comment.text}</p><button onClick={() => setComments((current) => current.filter((item) => item.id !== comment.id))} aria-label="댓글 삭제"><Trash2 size={14} /></button></div>
                ))}
                <div className="comment-input"><input value={commentText} onChange={(event) => setCommentText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') addComment() }} placeholder="응원의 말을 남겨보세요" /><button onClick={addComment}>등록</button></div>
              </section>
            </div>
          )}
        </>
      )}
    </>
  )
}

function MyPage({ goals, recordCount }: { goals: Goal[]; recordCount: number }) {
  const [notifications, setNotifications] = useState(true)
  const completed = goals.filter((goal) => goal.progress >= 100).length
  return (
    <>
      <section className="page-heading"><div><p className="eyebrow">MY PAGE</p><h1>마이페이지 <span>💜</span></h1></div></section>
      <section className="profile-card">
        <div className="profile-photo"><UserRound size={42} /></div>
        <div className="profile-details"><h2>DayUp 회원</h2><p>오늘도 나를 조금 더 성장시키는 중이에요.</p><button><Pencil size={15} />프로필 수정</button></div>
        <dl><div><dt>가입일</dt><dd>{formatKorean(new Date()).replace(/ .*/, '')}</dd></div><div><dt>친구</dt><dd>0명</dd></div><div><dt>전체 기록</dt><dd>{recordCount}회</dd></div><div><dt>완료 목표</dt><dd>{completed}개</dd></div></dl>
      </section>
      <section className="settings-grid">
        <article><h2>기록 공개 범위</h2><p>생활 습관 기록의 공개 범위를 설정합니다.</p><select defaultValue="friends"><option value="private">나만 보기</option><option value="friends">친구에게 공개</option></select></article>
        <article><h2>알림 설정</h2><p>응원과 목표 알림을 받습니다.</p><button className={`switch ${notifications ? 'on' : ''}`} onClick={() => setNotifications((value) => !value)}><span /></button></article>
        <article><h2>계정 설정</h2><p>비밀번호와 개인정보를 관리합니다.</p><button className="text-btn"><Settings size={16} />계정 정보</button></article>
        <article><h2>로그아웃</h2><p>현재 계정에서 로그아웃합니다.</p><button className="text-btn logout"><LogOut size={16} />로그아웃</button></article>
      </section>
    </>
  )
}

export default App
