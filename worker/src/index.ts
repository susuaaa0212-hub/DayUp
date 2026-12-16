import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'

type Bindings = {
  DB: D1Database
  PHOTOS: R2Bucket
  ASSETS: Fetcher
  APP_URL: string
}

type Variables = { userId: string }

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>()

const encoder = new TextEncoder()

function uuid() {
  return crypto.randomUUID()
}

function bytesToHex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return bytes
}

async function hashPassword(password: string, saltHex: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations: 100_000, hash: 'SHA-256' },
    key,
    256,
  )
  return bytesToHex(bits)
}

async function authMiddleware(c: any, next: () => Promise<void>) {
  const sessionId = getCookie(c, 'dayup_session')
  if (!sessionId) return c.json({ error: '로그인이 필요합니다.' }, 401)
  const session = await c.env.DB.prepare(
    'SELECT user_id, expires_at FROM sessions WHERE id = ?',
  ).bind(sessionId).first<{ user_id: string; expires_at: string }>()
  if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
    return c.json({ error: '세션이 만료되었습니다.' }, 401)
  }
  c.set('userId', session.user_id)
  await next()
}

app.use('/api/*', async (c, next) => {
  c.header('Access-Control-Allow-Origin', c.env.APP_URL || 'http://localhost:5173')
  c.header('Access-Control-Allow-Credentials', 'true')
  c.header('Access-Control-Allow-Headers', 'Content-Type')
  c.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS')
  if (c.req.method === 'OPTIONS') return c.text('', 204)
  await next()
})

app.post('/api/auth/signup', async (c) => {
  const body = await c.req.json<{ email: string; password: string; nickname: string }>()
  const email = body.email?.trim().toLowerCase()
  if (!email || !body.password || body.password.length < 8 || !body.nickname?.trim()) {
    return c.json({ error: '이메일, 닉네임 및 8자 이상 비밀번호가 필요합니다.' }, 400)
  }
  const exists = await c.env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first()
  if (exists) return c.json({ error: '이미 가입된 이메일입니다.' }, 409)

  const userId = uuid()
  const saltBytes = crypto.getRandomValues(new Uint8Array(16))
  const salt = bytesToHex(saltBytes.buffer)
  const passwordHash = await hashPassword(body.password, salt)
  const now = new Date().toISOString()
  await c.env.DB.batch([
    c.env.DB.prepare(
      'INSERT INTO users (id,email,nickname,bio,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?,?)',
    ).bind(userId, email, body.nickname.trim(), '', passwordHash, salt, now),
    c.env.DB.prepare(
      'INSERT INTO profiles (user_id,bio) VALUES (?,?)',
    ).bind(userId, ''),
    c.env.DB.prepare(
      'INSERT INTO privacy_settings (user_id) VALUES (?)',
    ).bind(userId),
  ])
  return c.json({ id: userId, email, nickname: body.nickname.trim() }, 201)
})

app.post('/api/auth/login', async (c) => {
  const body = await c.req.json<{ email: string; password: string }>()
  const email = body.email?.trim().toLowerCase()
  const user = await c.env.DB.prepare(
    'SELECT id,nickname,password_hash,password_salt FROM users WHERE email = ?',
  ).bind(email).first<{ id: string; nickname: string; password_hash: string; password_salt: string }>()
  if (!user || await hashPassword(body.password || '', user.password_salt) !== user.password_hash) {
    return c.json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' }, 401)
  }
  const sessionId = uuid()
  const now = new Date()
  const expires = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()
  await c.env.DB.prepare(
    'INSERT INTO sessions (id,user_id,expires_at,created_at) VALUES (?,?,?,?)',
  ).bind(sessionId, user.id, expires, now.toISOString()).run()
  setCookie(c, 'dayup_session', sessionId, {
    httpOnly: true,
    secure: c.req.url.startsWith('https'),
    sameSite: 'Lax',
    path: '/',
    expires: new Date(expires),
  })
  return c.json({ id: user.id, nickname: user.nickname, email })
})

app.post('/api/auth/logout', async (c) => {
  const sessionId = getCookie(c, 'dayup_session')
  if (sessionId) await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sessionId).run()
  deleteCookie(c, 'dayup_session', { path: '/' })
  return c.json({ ok: true })
})

app.use('/api/me/*', authMiddleware)

app.get('/api/me', async (c) => {
  const userId = c.get('userId')
  const user = await c.env.DB.prepare(
    'SELECT u.id,u.email,u.nickname,u.bio,u.created_at,p.avatar_url,p.notifications_enabled,p.default_visibility FROM users u LEFT JOIN profiles p ON p.user_id=u.id WHERE u.id=?',
  ).bind(userId).first()
  return c.json(user)
})

app.patch('/api/me', async (c) => {
  const userId = c.get('userId')
  const body = await c.req.json<{ nickname?: string; bio?: string; notifications_enabled?: boolean; default_visibility?: string }>()
  if (body.nickname !== undefined) await c.env.DB.prepare('UPDATE users SET nickname=? WHERE id=?').bind(body.nickname, userId).run()
  if (body.bio !== undefined) await c.env.DB.prepare('UPDATE users SET bio=? WHERE id=?').bind(body.bio, userId).run()
  await c.env.DB.prepare(
    'INSERT INTO profiles (user_id,bio,notifications_enabled,default_visibility) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET bio=excluded.bio,notifications_enabled=excluded.notifications_enabled,default_visibility=excluded.default_visibility',
  ).bind(userId, body.bio || '', body.notifications_enabled ? 1 : 0, body.default_visibility || 'private').run()
  return c.json({ ok: true })
})

app.get('/api/me/goals', async (c) => {
  const rows = await c.env.DB.prepare('SELECT * FROM goals WHERE user_id=? ORDER BY created_at DESC').bind(c.get('userId')).all()
  return c.json(rows.results)
})

app.post('/api/me/goals', async (c) => {
  const body = await c.req.json<{ title:string; description?:string; category?:string; period:string; start_date:string; due_date:string; report_cycles?:string[] }>()
  if (!body.title?.trim() || !body.period || !body.start_date || !body.due_date) return c.json({ error: '필수 목표 정보가 없습니다.' }, 400)
  const id = uuid()
  const now = new Date().toISOString()
  await c.env.DB.prepare(
    'INSERT INTO goals (id,user_id,title,description,category,period,start_date,due_date,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
  ).bind(id,c.get('userId'),body.title.trim(),body.description||'',body.category||'',body.period,body.start_date,body.due_date,now).run()
  for (const cycle of body.report_cycles || []) {
    await c.env.DB.prepare('INSERT OR IGNORE INTO goal_report_cycles (goal_id,cycle) VALUES (?,?)').bind(id,cycle).run()
  }
  return c.json({ id, title: body.title.trim(), period: body.period, start_date: body.start_date, due_date: body.due_date }, 201)
})

app.patch('/api/me/goals/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ title?:string; description?:string; period?:string; due_date?:string; progress?:number }>()
  const progress = body.progress === undefined ? null : Math.max(0, Math.min(100, body.progress))
  await c.env.DB.prepare(
    'UPDATE goals SET title=COALESCE(?,title),description=COALESCE(?,description),period=COALESCE(?,period),due_date=COALESCE(?,due_date),progress=COALESCE(?,progress),completed=CASE WHEN COALESCE(?,progress)>=100 THEN 1 ELSE completed END WHERE id=? AND user_id=?',
  ).bind(body.title??null,body.description??null,body.period??null,body.due_date??null,progress,progress,id,c.get('userId')).run()
  return c.json({ ok: true })
})

app.delete('/api/me/goals/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM goals WHERE id=? AND user_id=?').bind(c.req.param('id'),c.get('userId')).run()
  return c.json({ ok: true })
})

app.get('/api/me/custom-categories', async (c) => {
  const categories = await c.env.DB.prepare(
    'SELECT c.id,c.name,c.icon,c.description,c.sort_order, f.id as field_id,f.type,f.label,f.sort_order as field_sort FROM custom_categories c LEFT JOIN custom_record_fields f ON f.category_id=c.id WHERE c.user_id=? ORDER BY c.sort_order,c.created_at,f.sort_order',
  ).bind(c.get('userId')).all()
  const grouped = new Map<string, CustomCategory>()
  for (const row of categories.results as any[]) {
    if (!grouped.has(row.id)) grouped.set(row.id,{id:row.id,name:row.name,emoji:row.icon,description:row.description||'',fields:[]})
    if (row.field_id) grouped.get(row.id)?.fields.push({type:row.type,label:row.label})
  }
  return c.json([...grouped.values()])
})

type CustomCategory = { id:string; name:string; emoji:string; description:string; fields:Array<{type:string;label:string}> }

app.post('/api/me/custom-categories', async (c) => {
  const body = await c.req.json<{ id:string; name:string; emoji?:string; description?:string; fields?:Array<{type:string;label:string}> }>()
  if (!body.name?.trim() || !Array.isArray(body.fields) || body.fields.length === 0) {
    return c.json({ error: '카테고리 이름과 기록 형태가 필요합니다.' }, 400)
  }
  const id = body.id || uuid()
  await c.env.DB.prepare(
    'INSERT INTO custom_categories (id,user_id,name,icon,description,sort_order,created_at) VALUES (?,?,?,?,?,?,?)',
  ).bind(id,c.get('userId'),body.name.trim(),body.emoji||'✨',body.description||'',0,new Date().toISOString()).run()
  for (const [index, field] of body.fields.entries()) {
    await c.env.DB.prepare(
      'INSERT INTO custom_record_fields (id,category_id,type,label,options,sort_order) VALUES (?,?,?,?,?,?)',
    ).bind(uuid(),id,field.type,field.label,'[]',index).run()
  }
  return c.json({ id, name: body.name.trim() }, 201)
})

app.patch('/api/me/custom-categories/:id', async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ name:string; emoji?:string; description?:string; fields?:Array<{type:string;label:string}> }>()
  if (!body.name?.trim()) return c.json({ error: '카테고리 이름이 필요합니다.' }, 400)
  await c.env.DB.prepare(
    'UPDATE custom_categories SET name=?,icon=?,description=? WHERE id=? AND user_id=?',
  ).bind(body.name.trim(),body.emoji||'✨',body.description||'',id,c.get('userId')).run()
  await c.env.DB.prepare('DELETE FROM custom_record_fields WHERE category_id=?').bind(id).run()
  for (const [index, field] of (body.fields || []).entries()) {
    await c.env.DB.prepare(
      'INSERT INTO custom_record_fields (id,category_id,type,label,options,sort_order) VALUES (?,?,?,?,?,?)',
    ).bind(uuid(),id,field.type,field.label,'[]',index).run()
  }
  return c.json({ ok: true })
})

app.delete('/api/me/custom-categories/:id', async (c) => {
  await c.env.DB.prepare(
    'DELETE FROM custom_categories WHERE id=? AND user_id=?',
  ).bind(c.req.param('id'),c.get('userId')).run()
  return c.json({ ok: true })
})

app.get('/api/me/records', async (c) => {
  const date = c.req.query('date')
  let statement = c.env.DB.prepare('SELECT * FROM daily_records WHERE user_id=? ORDER BY date DESC, updated_at DESC').bind(c.get('userId'))
  if (date) statement = c.env.DB.prepare('SELECT * FROM daily_records WHERE user_id=? AND date=?').bind(c.get('userId'),date)
  const rows = await statement.all()
  return c.json(rows.results)
})

app.put('/api/me/records/:date/:habit', async (c) => {
  const date = c.req.param('date')
  const habit = c.req.param('habit')
  const body = await c.req.json<{ value?:string; done?:boolean; photo_url?:string }>()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return c.json({ error: '잘못된 날짜입니다.' }, 400)
  const id = `${c.get('userId')}:${date}:${habit}`
  await c.env.DB.prepare(
    'INSERT INTO daily_records (id,user_id,date,habit_id,value,done,photo_url,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id,date,habit_id) DO UPDATE SET value=excluded.value,done=excluded.done,photo_url=excluded.photo_url,updated_at=excluded.updated_at',
  ).bind(id,c.get('userId'),date,habit,body.value||'',body.done?1:0,body.photo_url||null,new Date().toISOString()).run()
  return c.json({ id, date, habit_id: habit, value: body.value||'', done: !!body.done })
})

app.put('/api/me/custom-records/:date/:categoryId', async (c) => {
  const date = c.req.param('date')
  const categoryId = c.req.param('categoryId')
  const body = await c.req.json<{ values_json?:string; photo_url?:string }>()
  const id = uuid()
  await c.env.DB.prepare(
    'INSERT INTO custom_record_entries (id,user_id,category_id,date,values_json,photo_url,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,category_id,date) DO UPDATE SET values_json=excluded.values_json,photo_url=excluded.photo_url,updated_at=excluded.updated_at',
  ).bind(id,c.get('userId'),categoryId,date,body.values_json||'{}',body.photo_url||null,new Date().toISOString()).run()
  return c.json({ ok: true })
})

app.get('/api/me/emotions', async (c) => {
  const date = c.req.query('date')
  let statement = c.env.DB.prepare('SELECT * FROM emotions WHERE user_id=? ORDER BY date DESC').bind(c.get('userId'))
  if (date) statement = c.env.DB.prepare('SELECT * FROM emotions WHERE user_id=? AND date=?').bind(c.get('userId'),date)
  return c.json((await statement.all()).results)
})

app.put('/api/me/emotions/:date', async (c) => {
  const date = c.req.param('date')
  const body = await c.req.json<{ emotion:string; intensity:number; reason?:string; memo?:string }>()
  const intensity = Math.max(1, Math.min(5, Number(body.intensity)))
  if (!body.emotion || !intensity) return c.json({ error: '감정과 강도가 필요합니다.' }, 400)
  await c.env.DB.prepare(
    'INSERT INTO emotions (id,user_id,date,emotion,intensity,reason,memo) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET emotion=excluded.emotion,intensity=excluded.intensity,reason=excluded.reason,memo=excluded.memo',
  ).bind(uuid(),c.get('userId'),date,body.emotion,intensity,body.reason||'',body.memo||'').run()
  return c.json({ ok: true })
})

app.get('/api/me/diaries', async (c) => {
  const date = c.req.query('date')
  let statement = c.env.DB.prepare('SELECT * FROM diaries WHERE user_id=? ORDER BY date DESC').bind(c.get('userId'))
  if (date) statement = c.env.DB.prepare('SELECT * FROM diaries WHERE user_id=? AND date=?').bind(c.get('userId'),date)
  return c.json((await statement.all()).results)
})

app.put('/api/me/diaries/:date', async (c) => {
  const date = c.req.param('date')
  const body = await c.req.json<{ title?:string; body?:string }>()
  await c.env.DB.prepare(
    'INSERT INTO diaries (id,user_id,date,title,body,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id,date) DO UPDATE SET title=excluded.title,body=excluded.body,updated_at=excluded.updated_at',
  ).bind(uuid(),c.get('userId'),date,body.title||'',body.body||'',new Date().toISOString()).run()
  return c.json({ ok: true })
})

app.delete('/api/me/diaries/:date', async (c) => {
  await c.env.DB.prepare('DELETE FROM diaries WHERE user_id=? AND date=?').bind(c.get('userId'),c.req.param('date')).run()
  return c.json({ ok: true })
})

app.post('/api/me/invites', async (c) => {
  const token = crypto.randomUUID().replace(/-/g,'')
  await c.env.DB.prepare(
    'INSERT INTO friend_invites (token,inviter_id,expires_at,created_at) VALUES (?,?,?,?)',
  ).bind(token,c.get('userId'),new Date(Date.now()+30*24*60*60*1000).toISOString(),new Date().toISOString()).run()
  return c.json({ token, url: `${c.env.APP_URL}/invite/${token}` }, 201)
})

app.get('/api/me/friends', async (c) => {
  const userId = c.get('userId')
  const rows = await c.env.DB.prepare(
    'SELECT u.id,u.nickname,u.bio,p.avatar_url,f.status FROM friendships f JOIN users u ON u.id=CASE WHEN f.requester_id=? THEN f.recipient_id ELSE f.requester_id END LEFT JOIN profiles p ON p.user_id=u.id WHERE f.requester_id=? OR f.recipient_id=?',
  ).bind(userId,userId,userId).all()
  return c.json(rows.results)
})

app.post('/api/me/friends/:userId/comment', async (c) => {
  return c.json({ error: '친구 관계를 먼저 확인해주세요.' }, 403)
})

app.get('/api/me/reports/:cycle', async (c) => {
  const cycle = c.req.param('cycle')
  if (!['week','month','year'].includes(cycle)) return c.json({ error: '잘못된 리포트 주기입니다.' }, 400)
  const rows = await c.env.DB.prepare(
    'SELECT * FROM reports WHERE user_id=? AND cycle=? ORDER BY period_start DESC',
  ).bind(c.get('userId'),cycle).all()
  return c.json(rows.results)
})

app.notFound((c) => {
  if (c.req.path === '/api' || c.req.path.startsWith('/api/')) {
    return c.text('404 Not Found', 404)
  }
  return c.env.ASSETS.fetch(c.req.raw)
})

export default app
