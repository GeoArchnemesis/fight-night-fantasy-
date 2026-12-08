// supabase/functions/telegram-bot/index.ts
// Fight Night Fantasy — Telegram Bot (Supabase Edge Function)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
const corsHeaders = { 'Content-Type': 'application/json' }
const ESPN_BASE = 'https://site.web.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard'
const SKIP_EVENT_RE = /contender series|dwcs/i   // DWCS — არ ვქმნით
const sb = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
)
const TG_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')!
const ODDS_API_KEY = Deno.env.get('ODDS_API_KEY') || ''
const ADMIN_CHAT_ID = Deno.env.get('TELEGRAM_CHAT_ID') || ''
const TG_WEBHOOK_SECRET = Deno.env.get('TELEGRAM_WEBHOOK_SECRET') || ''
const ADMIN_NOTIFY_SECRET = Deno.env.get('ADMIN_NOTIFY_SECRET') || ''
// Task 4, phase 2: "იუთუბი" ბრძანებისთვის -- იგივე GH_DISPATCH_TOKEN
// repository secret, რასაც supabase/functions/trigger-prerender და
// trigger-youtube-sync-იც იყენებენ (remap-ილი GITHUB_DISPATCH_TOKEN-ზე,
// იხ. .github/workflows/deploy-bot.yml).
const GITHUB_DISPATCH_TOKEN = Deno.env.get('GITHUB_DISPATCH_TOKEN') || ''

async function sendMsg(chatId: string | number, text: string) {
  await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
    method: 'POST', headers: corsHeaders,
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' })
  })
}

// Task 4, phase 2: "იუთუბი" ბრძანება -- youtube-sync.yml-ს (GitHub Actions)
// დაუყოვნებლივ უშვებს, იგივე workflow_dispatch call, რასაც
// supabase/functions/trigger-youtube-sync-იც აკეთებს ბრაუზერის მხრიდან.
// ცალკე ავტორიზაცია აქ არ სჭირდება -- ამ ფუნქციამდე მისასვლელად უკვე
// გავლილია ADMIN_CHAT_ID-ის შემოწმება (იხ. Deno.serve-ის თავი). ამ
// ბრძანების HTTP პასუხი (204) თავისთავად არაფერს ამბობს რეალურ
// შედეგზე -- ის scripts/youtube-sync.js-ის საკუთარი, უკვე არსებული
// sendTelegram()-ით მოვა, ცალკე შეტყობინებად, რამდენიმე წამში.
async function cmdYoutubeSync(): Promise<string> {
  if (!GITHUB_DISPATCH_TOKEN) return '🚨 GITHUB_DISPATCH_TOKEN არ არის კონფიგურირებული.'
  try {
    const gres = await fetch(
      'https://api.github.com/repos/GeoArchnemesis/fight-night-fantasy-/actions/workflows/youtube-sync.yml/dispatches',
      {
        method: 'POST',
        headers: {
          'Accept': 'application/vnd.github+json',
          'Authorization': 'Bearer ' + GITHUB_DISPATCH_TOKEN,
          'Content-Type': 'application/json',
          'User-Agent': 'fnf-ge-telegram-bot',
        },
        body: JSON.stringify({ ref: 'main' }),
      }
    )
    if (gres.status === 204) return '✅ იუთუბის სინქრონიზაცია დაიწყო — შედეგი მოვა რამდენიმე წამში.'
    const txt = await gres.text()
    return `🚨 GitHub dispatch ჩავარდა (HTTP ${gres.status}): ${txt.slice(0, 300)}`
  } catch (e) {
    return `🚨 შეცდომა: ${(e as Error).message}`
  }
}

function countryToFlag(alt: string): string {
  const map: Record<string, string> = {
    'USA':'🇺🇸','Canada':'🇨🇦','Mexico':'🇲🇽','Brazil':'🇧🇷','Argentina':'🇦🇷',
    'Colombia':'🇨🇴','Peru':'🇵🇪','Chile':'🇨🇱','Ecuador':'🇪🇨','Venezuela':'🇻🇪',
    'Uruguay':'🇺🇾','Jamaica':'🇯🇲','Trinidad and Tobago':'🇹🇹','Dominican Republic':'🇩🇴',
    'Puerto Rico':'🇵🇷','Guyana':'🇬🇾','Cuba':'🇨🇺','Aruba':'🇦🇼','Panama':'🇵🇦',
    'United Kingdom':'🇬🇧','England':'🏴󠁧󠁢󠁥󠁮󠁧󠁿','Scotland':'🏴󠁧󠁢󠁳󠁣󠁴󠁿','Wales':'🏴󠁧󠁢󠁷󠁬󠁳󠁿',
    'Ireland':'🇮🇪','France':'🇫🇷','Germany':'🇩🇪','Italy':'🇮🇹','Spain':'🇪🇸',
    'Netherlands':'🇳🇱','Poland':'🇵🇱','Sweden':'🇸🇪','Norway':'🇳🇴','Denmark':'🇩🇰',
    'Finland':'🇫🇮','Belgium':'🇧🇪','Austria':'🇦🇹','Switzerland':'🇨🇭',
    'Portugal':'🇵🇹','Czech Republic':'🇨🇿','Czechia':'🇨🇿','Hungary':'🇭🇺',
    'Romania':'🇷🇴','Serbia':'🇷🇸','Croatia':'🇭🇷','Bosnia and Herzegovina':'🇧🇦',
    'Bulgaria':'🇧🇬','Greece':'🇬🇷','Lithuania':'🇱🇹','Latvia':'🇱🇻','Estonia':'🇪🇪',
    'Moldova':'🇲🇩','Albania':'🇦🇱','North Macedonia':'🇲🇰','Montenegro':'🇲🇪',
    'Slovakia':'🇸🇰','Slovenia':'🇸🇮','Iceland':'🇮🇸','Kosovo':'🇽🇰',
    'Russia':'🇷🇺','Ukraine':'🇺🇦','Georgia':'🇬🇪','Armenia':'🇦🇲','Azerbaijan':'🇦🇿',
    'Kazakhstan':'🇰🇿','Uzbekistan':'🇺🇿','Kyrgyzstan':'🇰🇬','Tajikistan':'🇹🇯',
    'Turkmenistan':'🇹🇲','Belarus':'🇧🇾',
    'China':'🇨🇳','Japan':'🇯🇵','South Korea':'🇰🇷','Thailand':'🇹🇭','Philippines':'🇵🇭',
    'Indonesia':'🇮🇩','India':'🇮🇳','Mongolia':'🇲🇳','Myanmar':'🇲🇲','Vietnam':'🇻🇳',
    'Malaysia':'🇲🇾','Singapore':'🇸🇬','Taiwan':'🇹🇼','Pakistan':'🇵🇰',
    'Afghanistan':'🇦🇫','Iraq':'🇮🇶','Iran':'🇮🇷','Israel':'🇮🇱',
    'Australia':'🇦🇺','New Zealand':'🇳🇿','Fiji':'🇫🇯','Samoa':'🇼🇸',
    'Turkey':'🇹🇷','Türkiye':'🇹🇷','Saudi Arabia':'🇸🇦','UAE':'🇦🇪',
    'Bahrain':'🇧🇭','Jordan':'🇯🇴','Lebanon':'🇱🇧','Syria':'🇸🇾',
    'South Africa':'🇿🇦','Nigeria':'🇳🇬','Cameroon':'🇨🇲','Ghana':'🇬🇭',
    'Morocco':'🇲🇦','Egypt':'🇪🇬','Tunisia':'🇹🇳','Algeria':'🇩🇿',
    'Kenya':'🇰🇪','DR Congo':'🇨🇩','Senegal':'🇸🇳','Angola':'🇦🇴',
  }
  return map[alt] || '🏳️'
}

function nameSimilarity(a: string, b: string): number {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, ' ').trim().split(/\s+/).filter(Boolean)
  const wa = norm(a), wb = norm(b)
  let matches = 0
  for (const w of wa) {
    if (wb.some(x => x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4)))) matches++
  }
  return matches / Math.max(wa.length, wb.length, 1)
}

async function fetchAthleteDetails(espnId: string) {
  try {
    const res = await fetch(`https://sports.core.api.espn.com/v2/sports/mma/athletes/${espnId}`)
    const a = await res.json()
    return { age: a.age || null, height_cm: a.height ? Math.round(a.height * 2.54) : null, weight_kg: a.weight ? Math.round(a.weight * 0.4536) : null, reach_cm: a.reach ? Math.round(a.reach * 2.54) : null }
  } catch { return { age: null, height_cm: null, weight_kg: null, reach_cm: null } }
}

function parseESPNMethod(comp: any): string {
  const sources = [comp.headlines?.[0]?.description || '', comp.notes?.[0]?.headline || '', comp.status?.type?.description || '']
  for (const src of sources) {
    if (!src) continue
    const s = src.toLowerCase()
    if (s.includes('ko') || s.includes('tko')) return 'KO/TKO'
    if (s.includes('sub')) return 'Submission'
    if (s.includes('dec') || s.includes('decision') || s.includes('unanimous') || s.includes('split')) return 'Decision'
    if (s.includes('no contest')) return 'No Contest'
    if (s.includes('dq') || s.includes('disqualif')) return 'DQ'
  }
  return ''
}

// "კვლავ card-ზეა" დამთხვევა: AND-ლოგიკა (ორივე მხარე უნდა ემთხვეოდეს) — ერთი ID-ს OR-მატჩი
// false-positive-ს იძლევა, თუ headliner ბარელში დარჩა, მაგრამ ოპონენტი შეიცვალა
// (UFC Fight Night: Adesanya vs Magomedov → Adesanya vs Kopylov, production incident 2026-12-05:
// Adesanya-ს espn_id ორივე bout-ში ფიგურირებდა, ძველი fight 467 არასდროს ვოიდდებოდა).
// name-pair fallback — თუ ESPN-მა ერთ-ერთი მხარის espn_id შეცვალა (არასტაბილურია).
// auto.js-ში ზუსტად იგივე ფუნქციაა — ორივე ფაილი არ უნდა დაცილდეს ერთმანეთს.
function sameBout(idsA: (string | null | undefined)[], namesA: (string | null | undefined)[], idsB: (string | null | undefined)[], namesB: (string | null | undefined)[]): boolean {
  const a = (idsA || []).filter(Boolean).map(String)
  const b = (idsB || []).filter(Boolean).map(String)
  const bothIdsMatch = a.length === 2 && b.length === 2 && a.every(id => b.includes(id))
  const na = (namesA || []).filter(Boolean) as string[]
  const nb = (namesB || []).filter(Boolean) as string[]
  const bothNamesMatch = na.length === 2 && nb.length === 2 &&
    [...na].sort().join('|') === [...nb].sort().join('|')
  return bothIdsMatch || bothNamesMatch
}

async function upsertFighter(f: any): Promise<number | null> {
  const slug = f.name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-')
  const imageUrl = f.espn_id ? `https://a.espncdn.com/i/headshots/mma/players/full/${f.espn_id}.png` : null
  // ჯერ espn_id-ით (სახელი შეიძლება შეიცვალოს), მერე სახელით (auto.js upsertFighter-ის სარკე)
  let existing: any = null
  if (f.espn_id) ({ data: existing } = await sb.from('fighters').select('id,espn_id').eq('espn_id', f.espn_id).limit(1).maybeSingle())
  if (!existing) ({ data: existing } = await sb.from('fighters').select('id,espn_id').eq('name', f.name).limit(1).maybeSingle())
  if (existing) {
    // სახელი ემთხვევა, espn_id — არა: იგივე სახელის სხვა მებრძოლი (Anthony Romero 4684470 ≠ 5454993) → ჩანაწერს არ ვცვლით
    if (f.espn_id && existing.espn_id && String(existing.espn_id) !== String(f.espn_id)) {
      if (ADMIN_CHAT_ID) await sendMsg(ADMIN_CHAT_ID, `⚠️ <b>espn_id კონფლიქტი</b>\n\n${f.name}\nბაზაში: ${existing.espn_id}\nESPN: ${f.espn_id}\n\nშესაძლოა სხვა მებრძოლია იგივე სახელით — ჩანაწერი არ შევცვალე, შეამოწმე ხელით.`)
      return existing.id
    }
    const upd: any = {}
    if (f.age) upd.age = f.age; if (f.height_cm) upd.height_cm = f.height_cm
    if (f.weight_kg) upd.weight_kg = f.weight_kg; if (f.reach_cm) upd.reach_cm = f.reach_cm
    if (f.record) upd.record = f.record; if (f.espn_id) upd.espn_id = f.espn_id
    if (imageUrl) upd.image_url = imageUrl
    if (Object.keys(upd).length) await sb.from('fighters').update(upd).eq('id', existing.id)
    return existing.id
  }
  const { data, error } = await sb.from('fighters').insert({
    name: f.name, flag: f.flag, country: f.country, record: f.record || null,
    ufc_slug: slug, espn_id: f.espn_id || null, image_url: imageUrl,
    age: f.age || null, height_cm: f.height_cm || null, weight_kg: f.weight_kg || null, reach_cm: f.reach_cm || null,
  }).select().maybeSingle()
  if (error) return null
  return data?.id || null
}

// მხოლოდ ფოტოების განახლება — ივენთს/ბრძოლებს/კოეფიციენტებს/ბილეთებს არ ეხება
async function cmdUpdatePhotos(chatId: number): Promise<string> {
  // 1. მიმდინარე ივენთი DB-დან: ჯერ „ლაივი" (დაწყებული, არა completed, ბოლო 48სთ — app.js loadEventFromDB-ის სარკე),
  //    მერე უახლესი მომავალი, ბოლოს ბოლო წარსული
  const nowIso = new Date().toISOString()
  const liveFromIso = new Date(Date.now() - 48 * 3600000).toISOString()
  let { data: evRows } = await sb.from('events').select('id,name,event_date').neq('status', 'completed')
    .lte('event_date', nowIso).gte('event_date', liveFromIso).order('event_date', { ascending: false }).limit(1)
  if (!evRows || evRows.length === 0) {
    const up = await sb.from('events').select('id,name,event_date').gte('event_date', nowIso).order('event_date', { ascending: true }).limit(1)
    evRows = up.data
  }
  if (!evRows || evRows.length === 0) {
    const past = await sb.from('events').select('id,name,event_date').lt('event_date', nowIso).order('event_date', { ascending: false }).limit(1)
    evRows = past.data
  }
  if (!evRows || evRows.length === 0) return '❌ ივენთი ვერ მოიძებნა ბაზაში'
  const dbEvent = evRows[0]

  // 2. ESPN-იდან იგივე სახელის ივენთი — ძებნა ივენთის დღიდან (ლაივი/წარსული ივენთი დღევანდელზე ადრეა)
  const evDay = dbEvent.event_date ? new Date(dbEvent.event_date) : null
  const today = (evDay && evDay.getTime() < Date.now()) ? evDay : new Date()
  let espnData: any = null
  for (let i = 0; i <= 30; i++) {
    const d = new Date(today); d.setDate(d.getDate() + i)
    const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '')
    try {
      const res = await fetch(`${ESPN_BASE}?dates=${dateStr}`)
      const data = await res.json()
      if (data.events && data.events.length > 0 && data.events[0].name === dbEvent.name) { espnData = data; break }
      if (data.events && data.events.length > 0 && !espnData) espnData = data
    } catch {}
  }
  if (!espnData) return '❌ ESPN-ზე ივენთი ვერ მოიძებნა'
  const event = espnData.events[0]

  // 3. ყველა მებრძოლს მხოლოდ image_url + espn_id განუახლე (name-ით)
  let updated = 0, missing = 0
  const conflicts: string[] = []
  const comps = event.competitions || []
  for (const c of comps) {
    for (const comp of (c.competitors || [])) {
      const name = comp?.athlete?.fullName || ''
      const espnId = comp?.id || ''
      if (!name || !espnId) { missing++; continue }
      const imageUrl = `https://a.espncdn.com/i/headshots/mma/players/full/${espnId}.png`
      const { data: existing } = await sb.from('fighters').select('id,espn_id').eq('name', name).limit(1).maybeSingle()
      if (!existing) { missing++; continue }
      // სხვა espn_id უკვე აქვს → იგივე სახელის სხვა მებრძოლი შეიძლება იყოს; არ ვცვლით (knownPairs-ს არღვევს)
      if (existing.espn_id && String(existing.espn_id) !== String(espnId)) { conflicts.push(`${name}: ${existing.espn_id} → ${espnId}`); continue }
      await sb.from('fighters').update({ image_url: imageUrl, espn_id: espnId }).eq('id', existing.id)
      updated++
    }
  }
  return `✅ <b>ფოტოები განახლდა</b>\n\n${event.name}\n🖼️ ${updated} მებრძოლი განახლდა${missing ? `\n⚠️ ${missing} ვერ მოიძებნა` : ''}${conflicts.length ? `\n\n⚠️ espn_id კონფლიქტი (არ შევცვალე):\n${conflicts.map(c => '• ' + c).join('\n')}` : ''}`
}

async function cmdUpdateEvent(chatId: number): Promise<string> {
  const today = new Date()
  let espnData: any = null
  for (let i = 0; i <= 30; i++) {
    const d = new Date(today); d.setDate(d.getDate() + i)
    const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '')
    try {
      const res = await fetch(`${ESPN_BASE}?dates=${dateStr}`)
      const data = await res.json()
      const fresh = (data.events || []).filter((ev: any) => !SKIP_EVENT_RE.test(ev.name || ''))
      if (fresh.length > 0) { espnData = { ...data, events: fresh }; break }
    } catch {}
  }
  if (!espnData) return '❌ მომდევნო 30 დღეში UFC ივენთი ვერ მოიძებნა'
  const event = espnData.events[0]
  const venue = event.competitions[0]?.venue
  const city = venue?.address?.city || '', country = venue?.address?.country || ''
  const location = city && country ? `${city}, ${country}` : city || country
  // #8: დუბლის შემოწმება case-insensitive-ად (ilike) — auto.js-ის იდენტურად
  const { data: existingRows, error: existingErr } = await sb.from('events')
    .select('id').ilike('name', event.name).order('id', { ascending: true })
  if (existingErr) return `❌ ივენთის შემოწმება ვერ მოხერხდა: ${existingErr.message}`
  if (existingRows && existingRows.length > 0) {
    return `ℹ️ ივენთი უკვე არსებობს (${existingRows.length} ჩანაწერი):\n<b>${event.name}</b>`
  }
  // #9: ჯერ ივენთი იქმნება — ბალანსების რესეტი მხოლოდ წარმატებული insert-ის შემდეგ
  const { data: evData, error: evErr } = await sb.from('events').insert({
    name: event.name, location, event_date: event.date, status: 'upcoming'
  }).select().maybeSingle()
  if (evErr) {
    // #8: unique index-მა (events_name_lower_unique) დაიჭირა პარალელური insert
    if ((evErr as any).code === '23505') return `ℹ️ ივენთი პარალელურად შეიქმნა — დუბლი აღკვეთილია:\n<b>${event.name}</b>`
    return `❌ ივენთის შეცდომა: ${evErr.message}`
  }
  // #7: ბალანსის reset მხოლოდ მაშინ, თუ ძველ ივენთებზე pending ბილეთი აღარ დარჩა
  // (თორემ ჩამოჭრილი stake-ები "უფასო" ხდება). Settlement ჯერ უნდა დასრულდეს.
  const { count: leftoverPending } = await sb.from('tickets')
    .select('id', { count: 'exact', head: true }).eq('status', 'pending')
  if ((leftoverPending || 0) > 0) {
    return `⚠️ ივენთი შეიქმნა, მაგრამ ბალანსები არ დარესეტდა — ${leftoverPending} pending ბილეთია ძველ ივენთზე.\nჯერ გაუშვი settlement (<b>settle</b>), მერე <b>reset</b>.`
  }
  await sb.from('users').update({ balance: 1000 }).gte('id', '00000000-0000-0000-0000-000000000000')
  const comps = [...event.competitions].reverse()
  let saved = 0
  for (let idx = 0; idx < comps.length; idx++) {
    const c = comps[idx]
    const redC = c.competitors.find((x: any) => x.order === 1) || c.competitors[0]
    const blueC = c.competitors.find((x: any) => x.order === 2) || c.competitors[1]
    const rounds = c.format?.regulation?.periods || 3
    const redDet = redC?.id ? await fetchAthleteDetails(redC.id) : {}
    const blueDet = blueC?.id ? await fetchAthleteDetails(blueC.id) : {}
    const red = { name: redC?.athlete?.fullName || '', flag: countryToFlag(redC?.athlete?.flag?.alt || ''), country: redC?.athlete?.flag?.alt || '', record: redC?.records?.[0]?.summary || '', espn_id: redC?.id || '', ...redDet }
    const blue = { name: blueC?.athlete?.fullName || '', flag: countryToFlag(blueC?.athlete?.flag?.alt || ''), country: blueC?.athlete?.flag?.alt || '', record: blueC?.records?.[0]?.summary || '', espn_id: blueC?.id || '', ...blueDet }
    const redId = await upsertFighter(red)
    const blueId = await upsertFighter(blue)
    if (!redId || !blueId) continue
    const { error } = await sb.from('fights').insert({
      event_id: evData!.id, red_fighter_id: redId, blue_fighter_id: blueId,
      weight_class: c.type?.abbreviation || 'Unknown', max_rounds: rounds,
      bout_order: idx + 1, red_odds: null, blue_odds: null, show_details: false, status: 'upcoming',
    })
    if (!error) saved++
  }
  return `✅ <b>ივენთი შეიქმნა</b>\n\n${event.name}\n📍 ${location}\n🥊 ${saved} ბრძოლა`
}

// ── არსებულ ივენთს ESPN-ს ვადარებთ: დაკლებულ ბრძოლებს ვამატებთ, ზედმეტს ვაფრთხილებთ ──
// ახალ ივენთს არ ვქმნით, არსებულ ბრძოლებს/ბალანსს არ ვცვლით.
async function cmdSyncFights(chatId: number): Promise<string> {
  let { data: evRows } = await sb.from('events').select('id,name,event_date')
    .eq('status', 'upcoming').gte('event_date', new Date(Date.now() - 2 * 864e5).toISOString())
    .order('event_date', { ascending: true }).limit(1)
  if (!evRows?.length) {
    const r = await sb.from('events').select('id,name,event_date').eq('status', 'upcoming').order('event_date', { ascending: false }).limit(1)
    evRows = r.data
  }
  if (!evRows?.length) return 'ℹ️ upcoming ივენთი ვერ მოიძებნა.'
  const ev = evRows[0]

  let espnData: any = null
  try {
    const dateStr = new Date(ev.event_date).toISOString().slice(0, 10).replace(/-/g, '')
    let res = await fetch(`${ESPN_BASE}?dates=${dateStr}`)
    if (res.ok) espnData = await res.json()
    if (!espnData?.events?.length) { res = await fetch(ESPN_BASE); if (res.ok) espnData = await res.json() }
  } catch (e) { return `❌ ESPN კავშირი ვერ მოხერხდა: ${(e as Error).message}` }
  if (!espnData?.events?.length) return '❌ ESPN-ზე ივენთი ვერ მოიძებნა.'

  const event = espnData.events.find((e: any) => e.name === ev.name) || espnData.events[0]

  const { data: dbFights } = await sb.from('fights')
    .select('id,bout_order,is_voided,red:fighters!red_fighter_id(name,espn_id),blue:fighters!blue_fighter_id(name,espn_id)')
    .eq('event_id', ev.id)
  const _nn = (x: any) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
  const _pk = (a: any, b: any) => [String(a || ''), String(b || '')].sort().join('|')
  const _nk = (a: any, b: any) => [_nn(a), _nn(b)].sort().join('|')
  // წყვილი „ცნობილია" espn_id-ით ან სახელით, void-ების ჩათვლით (auto.js syncNewFights-ის სარკე):
  // espn_id არასტაბილურია (UFC 332-ზე ბრძოლა 4-ჯერ დაემატა), ხელით void-ი ხელახლა არ უნდა დაემატოს
  const knownPairs = new Set<string>()
  const knownNames = new Set<string>()
  let maxOrder = 0
  for (const f of (dbFights || []) as any[]) {
    knownPairs.add(_pk(f.red?.espn_id, f.blue?.espn_id))
    if (f.red?.name && f.blue?.name) knownNames.add(_nk(f.red.name, f.blue.name))
    if ((f.bout_order || 0) > maxOrder) maxOrder = f.bout_order
  }

  const comps = [...event.competitions].reverse()
  const espnIds = new Set<string>()
  for (const c of comps) for (const x of (c.competitors || [])) if (x.id) espnIds.add(String(x.id))

  let added = 0
  const addedNames: string[] = []
  const failed: string[] = []
  for (const c of comps) {
    const redC = c.competitors.find((x: any) => x.order === 1) || c.competitors[0]
    const blueC = c.competitors.find((x: any) => x.order === 2) || c.competitors[1]
    if (!redC || !blueC) continue
    if (knownPairs.has(_pk(redC.id, blueC.id))) continue
    if (knownNames.has(_nk(redC.athlete?.fullName, blueC.athlete?.fullName))) continue
    // დაწყებულ/დასრულებულ bout-ს ახალ (ფსონისთვის ღია) ბრძოლად არ ვამატებთ — თორემ ავტო-ვოიდით
    // ნეიტრალებული წყვილი (no contest და ა.შ.) ლაივ ივენთზე ხელახლა upcoming-ად დაემატებოდა.
    // (auto.js syncNewFights-ს მხოლოდ ივენთამდე უშვებს — hoursUntil > 1)
    if (c.status?.type?.state && c.status.type.state !== 'pre') continue
    const rounds = c.format?.regulation?.periods || 3
    const redDet = redC?.id ? await fetchAthleteDetails(redC.id) : {}
    const blueDet = blueC?.id ? await fetchAthleteDetails(blueC.id) : {}
    const red = { name: redC?.athlete?.fullName || '', flag: countryToFlag(redC?.athlete?.flag?.alt || ''), country: redC?.athlete?.flag?.alt || '', record: redC?.records?.[0]?.summary || '', espn_id: redC?.id || '', ...redDet }
    const blue = { name: blueC?.athlete?.fullName || '', flag: countryToFlag(blueC?.athlete?.flag?.alt || ''), country: blueC?.athlete?.flag?.alt || '', record: blueC?.records?.[0]?.summary || '', espn_id: blueC?.id || '', ...blueDet }
    const redId = await upsertFighter(red)
    const blueId = await upsertFighter(blue)
    if (!redId || !blueId) continue
    maxOrder++
    const { error } = await sb.from('fights').insert({
      event_id: ev.id, red_fighter_id: redId, blue_fighter_id: blueId,
      weight_class: c.type?.abbreviation || 'Unknown', max_rounds: rounds,
      bout_order: maxOrder, is_title_bout: rounds === 5, red_odds: null, blue_odds: null, show_details: false, status: 'upcoming',
    })
    if (!error) {
      added++; addedNames.push(`${red.name} vs ${blue.name} (espn ${redC.id} / ${blueC.id})`)
      knownPairs.add(_pk(redC.id, blueC.id)); knownNames.add(_nk(red.name, blue.name))
    } else failed.push(`${red.name} vs ${blue.name} — ${error.message}`)
  }

  const extras: string[] = []
  for (const f of (dbFights || []) as any[]) {
    const rid = String(f.red?.espn_id || ''), bid = String(f.blue?.espn_id || '')
    if (!((rid && espnIds.has(rid)) || (bid && espnIds.has(bid)))) extras.push(`${f.red?.name || '?'} vs ${f.blue?.name || '?'}`)
  }

  // ── bout_order-ის სრული გასწორება ESPN-ის რიგით (append-ის ნაცვლად რეალური პოზიცია) ──
  const posMap = new Map<string, number>()
  comps.forEach((c: any, idx: number) => {
    const nm = (c.competitors || []).map((x: any) => _nn(x.athlete?.fullName)).filter(Boolean).sort()
    if (nm.length === 2) posMap.set(nm.join('|'), idx + 1)
  })
  const { data: allF } = await sb.from('fights')
    .select('id,bout_order,red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name)')
    .eq('event_id', ev.id)
  let maxPos = comps.length, reordered = 0
  for (const f of (allF || []) as any[]) {
    const key = [_nn(f.red?.name), _nn(f.blue?.name)].sort().join('|')
    let pos = posMap.get(key)
    if (pos == null) { maxPos++; pos = maxPos }
    if (f.bout_order !== pos) { await sb.from('fights').update({ bout_order: pos }).eq('id', f.id); reordered++ }
  }

  let out = `🔄 <b>ბრძოლების სინქი — ${ev.name}</b>\n\nESPN-ზე: ${comps.length} · ბაზაში იყო: ${(dbFights || []).length}`
  if (reordered > 0) out += `\n🔢 რიგი (bout_order) გასწორდა ${reordered} ბრძოლაზე`
  out += added > 0 ? `\n\n➕ დაემატა ${added}:\n${addedNames.map(n => '🥊 ' + n).join('\n')}` : '\n\n✅ ახალი ბრძოლა არ იყო — ყველა ბაზაშია.'
  if (failed.length) out += `\n\n❌ ვერ დაემატა:\n${failed.map(n => '• ' + n).join('\n')}`
  if (extras.length) out += `\n\n⚠️ ბაზაშია, ESPN-ზე აღარ (შესაძლოა გაუქმდა):\n${extras.map(n => '• ' + n).join('\n')}\n<i>ავტომატურად არ წავშალე — ბილეთი შეიძლება ეხებოდეს. საჭიროებისას ხელით void.</i>`
  if (added > 0) out += `\n\n➡️ კოეფები მომდევნო "ufc კოეფ"-ზე ჩაიწერება.`
  return out
}

async function cmdUpdateOdds(chatId: number): Promise<string> {
  if (!ODDS_API_KEY) return '❌ ODDS_API_KEY არ არის კონფიგურირებული'
  const { data: upcomingEvents } = await sb.from('events').select('id,name').eq('status', 'upcoming').order('event_date', { ascending: true }).limit(1)
  if (!upcomingEvents || upcomingEvents.length === 0) return '❌ upcoming ივენთი ვერ მოიძებნა'
  const ev = upcomingEvents[0]
  const { data: fights } = await sb.from('fights').select('id,red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name)').eq('event_id', ev.id).eq('status', 'upcoming')
  if (!fights || fights.length === 0) return '❌ ბრძოლები ვერ მოიძებნა'
  const url = `https://api.the-odds-api.com/v4/sports/mma_mixed_martial_arts/odds/?apiKey=${ODDS_API_KEY}&regions=eu&markets=h2h&oddsFormat=decimal`
  const oddsRes = await fetch(url)
  const oddsData = await oddsRes.json()
  let updated = 0
  const lines: string[] = []
  for (const fight of fights) {
    const redName = (fight as any).red?.name || '', blueName = (fight as any).blue?.name || ''
    let bestGame: any = null, bestScore = 0
    for (const game of oddsData) {
      const score = Math.max(
        nameSimilarity(game.home_team, redName) + nameSimilarity(game.away_team, blueName),
        nameSimilarity(game.home_team, blueName) + nameSimilarity(game.away_team, redName)
      )
      if (score > bestScore) { bestScore = score; bestGame = game }
    }
    if (bestScore < 1.0 || !bestGame) continue   // #14
    const preferred = ['pinnacle', 'betonlineag', 'betsson', 'nordicbet', 'coolbet']
    let bm: any = null
    for (const key of preferred) { bm = bestGame.bookmakers.find((b: any) => b.key === key); if (bm) break }
    if (!bm) bm = bestGame.bookmakers?.[0]
    const h2h = bm?.markets?.find((m: any) => m.key === 'h2h')
    if (!h2h) continue
    const redOdds = h2h.outcomes.find((o: any) => nameSimilarity(o.name, redName) > 0.4)?.price
    const blueOdds = h2h.outcomes.find((o: any) => nameSimilarity(o.name, blueName) > 0.4)?.price
    if (!redOdds || !blueOdds) continue
    await sb.from('fights').update({ red_odds: Math.round(redOdds * 100) / 100, blue_odds: Math.round(blueOdds * 100) / 100 }).eq('id', fight.id)
    lines.push(`${redName.split(' ').pop()} <b>${redOdds.toFixed(2)}</b> | ${blueName.split(' ').pop()} <b>${blueOdds.toFixed(2)}</b>`)
    updated++
  }
  return `📊 <b>კოეფიციენტები განახლდა</b>\n${ev.name}\n\n${updated}/${fights.length} ბრძოლა\n\n${lines.join('\n')}`
}

async function cmdSettle(chatId: number): Promise<string> {
  const { data: events } = await sb.from('events').select('id,name').in('status', ['upcoming', 'completed']).order('event_date', { ascending: false })
  if (!events || events.length === 0) return '❌ ივენთი ვერ მოიძებნა'
  let targetEvent: any = null
  for (const ev of events) {
    const { data: f } = await sb.from('fights').select('id').eq('event_id', ev.id).eq('status', 'completed').limit(1)
    if (f && f.length > 0) { targetEvent = ev; break }
  }
  if (!targetEvent) return '❌ completed ბრძოლა ვერ მოიძებნა — ჯერ შედეგები შეიყვანე'

  // #5: settlement მთლიანად სერვერზე, ერთ ატომურ ტრანზაქციაში (settle_event_tickets RPC).
  // ბილეთების/ქულების/refund-ის/ივენთის-დახურვის მთელი ლოგიკა ერთ ადგილასაა —
  // auto.js-იც და ადმინ პანელიც (admin_settle_event) იმავე ფუნქციას იყენებენ.
  const { data: res, error } = await sb.rpc('settle_event_tickets', { p_event_id: targetEvent.id })
  if (error || !res?.ok) return `❌ Settlement ჩავარდა: ${res?.error || error?.message || 'უცნობი შეცდომა'}`

  return `🏁 <b>Settlement დასრულდა</b>\n${targetEvent.name}\n\n✅ ${res.won} მოგებული\n❌ ${res.lost} წაგებული\n⏭ ${res.skipped} გამოტოვებული${res.voided > 0 ? `\n↩️ ${res.voided} სრული void (stake დაბრუნდა)` : ''}${res.unmatched_winner > 0 ? `\n🚨 ${res.unmatched_winner} leg: გამარჯვებულის სახელი ვერ დაემთხვა — ხელით შეამოწმე` : ''}`
}

async function cmdFetchResults(chatId: number): Promise<string> {
  const { data: allEvents } = await sb.from('events').select('id,name,event_date').in('status', ['upcoming', 'completed']).order('event_date', { ascending: false })
  if (!allEvents || allEvents.length === 0) return '❌ ივენთი ვერ მოიძებნა'
  let ev: any = null
  for (const e of allEvents) {
    const { data: upFights } = await sb.from('fights').select('id').eq('event_id', e.id).eq('status', 'upcoming').limit(1)
    if (upFights && upFights.length > 0) { ev = e; break }
  }
  if (!ev) ev = allEvents[0]
  const dateStr = new Date(ev.event_date).toISOString().slice(0, 10).replace(/-/g, '')
  const res = await fetch(`${ESPN_BASE}?dates=${dateStr}`)
  const data = await res.json()
  if (!data.events || !data.events.length) return '❌ ESPN: ივენთი ვერ მოიძებნა'
  // ორმაგი card-ის დღეს სწორ ივენთს სახელით ვირჩევთ
  const espnEvent = data.events.find((e: any) => e.name === ev.name) || data.events[0]
  if (espnEvent.status?.type?.state === 'pre') return 'ℹ️ ივენთი ჯერ არ დაწყებულა'
  // espn_id აუცილებელია ID-ზე დაფუძნებული დამთხვევისა და ჩანაცვლების დეტექციისთვის (auto.js-ის სარკე)
  const { data: dbFights } = await sb.from('fights')
    .select('id,status,is_voided,red:fighters!red_fighter_id(name,espn_id),blue:fighters!blue_fighter_id(name,espn_id)')
    .eq('event_id', ev.id)
  if (!dbFights) return '❌ ბრძოლები ვერ მოიძებნა DB-ში'
  let updated = 0, voidedCount = 0
  const lines: string[] = []
  const handledIds = new Set<number>()   // ამ გაშვებაზე შედეგ/ვოიდ-მიღებული — ვოიდის pass-მა რომ არ გადააკეთოს
  const _nnm = (x: any) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
  for (const comp of espnEvent.competitions) {
    if (comp.status?.type?.state !== 'post') continue
    const winner = comp.competitors.find((c: any) => c.winner)
    if (!winner) continue
    const winnerName = winner.athlete?.fullName || ''
    const method = parseESPNMethod(comp)
    const round = comp.status?.period || ''

    const espnNames = (comp.competitors || []).map((c: any) => _nnm(c.athlete?.fullName)).filter(Boolean)
    if (espnNames.length < 2) { lines.push(`⚠️ competitor სახელები აკლია ("${winnerName}") — გამოტოვება`); continue }
    const espnPairKey = [...espnNames].sort().join('|')
    // (1) პირველი სრული pass: არა-void ბრძოლა იმავე წყვილით (ორივე მებრძოლის სახელით).
    // განზრახ ორი ცალკე pass-ია (არა ერთიანი sameBout) — ეს არის გამარჯვებულის მინიჭების კოდი,
    // და iteration order არ უნდა წყვეტდეს რომელი ჩანაწერი მოიგოს, თუ ერთი ID-ით ემთხვევა, მეორე სახელით.
    let match: any = dbFights.find((f: any) => !f.is_voided &&
      [_nnm(f.red?.name), _nnm(f.blue?.name)].sort().join('|') === espnPairKey)
    // (2) fallback — espn_id-ით (ორივე მხარე), თუ სახელი ოდნავ განსხვავდება
    if (!match) {
      const ids = (comp.competitors || []).map((c: any) => String(c.id || '')).filter(Boolean)
      match = dbFights.find((f: any) => !f.is_voided && f.red?.espn_id && f.blue?.espn_id &&
        ids.includes(String(f.red.espn_id)) && ids.includes(String(f.blue.espn_id)))
    }
    if (!match) { lines.push(`⚠️ ბრძოლა წყვილით ვერ დაემთხვა ("${winnerName}") — გამოტოვება`); continue }

    const wn = _nnm(winnerName)
    const redN = _nnm(match.red?.name), blueN = _nnm(match.blue?.name)
    let exactWinner: string | null = null
    if (wn && (wn === redN || redN.includes(wn) || wn.includes(redN)))       exactWinner = match.red.name
    else if (wn && (wn === blueN || blueN.includes(wn) || wn.includes(blueN))) exactWinner = match.blue.name
    if (!exactWinner) { lines.push(`⚠️ გამარჯვებული "${winnerName}" ვერ დაემთხვა მხარეებს — გამოტოვება`); continue }

    await sb.from('fights').update({ status: 'completed', result_winner: exactWinner, result_method: method, result_round: round ? parseInt(round) : null }).eq('id', match.id)
    handledIds.add(match.id)
    lines.push(`🏆 ${exactWinner} (${method}, R${round})`)
    updated++
  }

  // ── გაუქმებული/მოხსნილი ბრძოლების ავტო-ვოიდი (auto.js fetchResultsAndSettle-ის სარკე) ──
  // მხოლოდ როცა მთელი ივენთი დასრულებულია. DB-ში ჯერ კიდევ 'upcoming' ბრძოლა, რომელსაც ESPN card-ზე
  // შედეგი არ აქვს (მოხსნილი / canceled / no contest / draw) → is_voided:true; settlement-ი stake-ს დააბრუნებს.
  if (espnEvent.status?.type?.state === 'post') {
    // card-ზე მყოფი ყველა მებრძოლის id/სახელი ცალ-ცალკე (წყვილის მიუხედავად) — რომ განვასხვაოთ
    // "ოპონენტი შეიცვალა" (ერთი მხარე მაინც კვლავ card-ზეა) vs "ვერცერთი ვერ მოიძებნა"
    // (უფრო საეჭვო — შესაძლოა ESPN-ის მხრიდან მონაცემის პრობლემა იყოს, არა რეალური გაუქმება).
    const cardIds = new Set<string>()
    const cardNames = new Set<string>()
    for (const c of espnEvent.competitions) {
      for (const x of (c.competitors || [])) {
        if (x.id) cardIds.add(String(x.id))
        const nm = _nnm(x.athlete?.fullName)
        if (nm) cardNames.add(nm)
      }
    }

    for (const f of dbFights as any[]) {
      if (f.status !== 'upcoming' || f.is_voided || handledIds.has(f.id)) continue
      const rid = String(f.red?.espn_id || ''), bid = String(f.blue?.espn_id || '')
      const rName = _nnm(f.red?.name), bName = _nnm(f.blue?.name)
      // sameBout-ს სჭირდება ან ორივე id, ან ორივე სახელი — ვტოვებთ მხოლოდ თუ არც ერთი წყვილი არ გვაქვს
      const haveIdPair = !!(rid && bid)
      const haveNamePair = !!(rName && bName)
      if (!haveIdPair && !haveNamePair) { lines.push(`⚠️ ვოიდის შემოწმება ვერ ხერხდება (არც espn_id და არც სახელი სრულია): ${f.red?.name} vs ${f.blue?.name}`); continue }
      // "card-ზეა" მხოლოდ თუ ორივე მხარე ემთხვევა (id-ით ან სახელით) — იხ. sameBout().
      // ერთი ID-ს OR-მატჩი ამას გამოტოვებდა, თუ headliner დარჩა, ოპონენტი კი შეიცვალა.
      const comp = espnEvent.competitions.find((c: any) => {
        const cIds = (c.competitors || []).map((x: any) => String(x.id || ''))
        const cNames = (c.competitors || []).map((x: any) => _nnm(x.athlete?.fullName)).filter(Boolean)
        return sameBout([rid, bid], [rName, bName], cIds, cNames)
      })

      let reason = ''
      if (!comp) {
        // წყვილი აღარ არსებობს, მაგრამ შეიძლება ერთი (ან ორივე) მხარე ცალ-ცალკე მაინც იყოს
        // card-ზე, სხვა ოპონენტთან — ეს არის ჩანაცვლება, არა სრული გაუქმება.
        const redOn = (rid && cardIds.has(rid)) || (rName && cardNames.has(rName))
        const blueOn = (bid && cardIds.has(bid)) || (bName && cardNames.has(bName))
        reason = (redOn || blueOn)
          ? 'ერთი მებრძოლი კვლავ card-ზეა, ოპონენტი შეიცვალა (ჩანაცვლება)'
          : 'ვერცერთი მებრძოლი ვერ მოიძებნა card-ზე (საეჭვო — შესაძლოა ESPN-ის მონაცემის პრობლემა იყოს)'
      } else {
        const tname = (comp.status?.type?.name || '').toUpperCase()
        const tdesc = (comp.status?.type?.description || '').toLowerCase()
        const hasWinner = (comp.competitors || []).some((c: any) => c.winner)
        if (tname.includes('CANCEL') || tname.includes('POSTPON') || tdesc.includes('cancel') || tdesc.includes('postpon')) reason = 'ESPN: canceled/postponed'
        else if (comp.status?.type?.state === 'post' && !hasWinner) reason = 'დასრულდა გამარჯვებულის გარეშე (no contest / draw)'
        // სხვა შემთხვევაში (ჯერ არ დამთავრებულა / გამარჯვებული ვერ დაემთხვა) — ხელს არ ვახლებთ
      }
      if (!reason) continue
      await sb.from('fights').update({ status: 'completed', is_voided: true }).eq('id', f.id)
      handledIds.add(f.id)
      lines.push(`⚖️ ${f.red?.name} vs ${f.blue?.name} — ${reason}`)
      voidedCount++
    }
  }
  if (updated === 0 && voidedCount === 0) return 'ℹ️ დასრულებული ბრძოლები ვერ მოიძებნა'
  return `🏆 <b>შედეგები განახლდა</b>\n${ev.name}\n\n${lines.join('\n')}${voidedCount ? `\n\n⚖️ ${voidedCount} ბრძოლა ნეიტრალდა — stake settlement-ზე დაბრუნდება` : ''}`
}

async function cmdFull(chatId: number): Promise<string> {
  const lines: string[] = ['🔄 <b>სრული ციკლი დაიწყო...</b>\n']
  await sendMsg(chatId, '⏳ 1/4 — ივენთის შემოწმება...')
  const evResult = await cmdUpdateEvent(chatId)
  lines.push(evResult)
  await sendMsg(chatId, '⏳ 2/4 — კოეფიციენტები...')
  const oddsResult = await cmdUpdateOdds(chatId)
  lines.push('\n' + oddsResult)
  await sendMsg(chatId, '⏳ 3/4 — ESPN შედეგები...')
  const resultsResult = await cmdFetchResults(chatId)
  lines.push('\n' + resultsResult)
  await sendMsg(chatId, '⏳ 4/4 — Settlement...')
  const settleResult = await cmdSettle(chatId)
  lines.push('\n' + settleResult)
  return lines.join('\n')
}

async function cmdStatus(chatId: number): Promise<string> {
  const { data: ev } = await sb.from('events').select('name,event_date,status').order('event_date', { ascending: false }).limit(1).maybeSingle()
  const { data: users } = await sb.from('users').select('id')
  const { data: tickets } = await sb.from('tickets').select('id,status')
  const pending = tickets?.filter(t => t.status === 'pending').length || 0
  const won = tickets?.filter(t => t.status === 'won').length || 0
  const lost = tickets?.filter(t => t.status === 'lost').length || 0
  const eventDate = ev ? new Date(ev.event_date) : null
  const hoursUntil = eventDate ? Math.round((eventDate.getTime() - Date.now()) / 3600000) : '?'
  return `📊 <b>სტატუსი</b>\n\n📅 ${ev?.name || '—'}\n⏰ ${hoursUntil > 0 ? hoursUntil + ' საათი დარჩა' : 'დასრულებულია'}\n📌 სტატუსი: ${ev?.status || '—'}\n\n👥 ${users?.length || 0} მომხმარებელი\n🎫 ${pending} pending | ${won} won | ${lost} lost`
}

async function cmdResetBalances(chatId: number, force = false): Promise<string> {
  // #7: აქტიური ივენთის pending ბილეთების დროს რესეტი stake-ებს "უფასოს" გახდიდა
  // (ჩამოჭრა უქმდება, ბილეთი კი ცოცხალი რჩება). ამიტომ დაცვა — გადალახვა: "reset force"
  if (!force) {
    const { data: activeEvents } = await sb.from('events').select('id').neq('status', 'completed')
    const ids = (activeEvents || []).map((e: any) => e.id)
    if (ids.length) {
      const { count: pendCount } = await sb.from('tickets').select('id', { count: 'exact', head: true }).in('event_id', ids).eq('status', 'pending')
      if ((pendCount || 0) > 0) {
        return `⛔ აქტიურ ივენთზე ${pendCount} pending ბილეთია — რესეტი მათ stake-ებს ეფექტურად გააუქმებდა.\n\nთუ მაინც გინდა, დაწერე: <b>reset force</b>`
      }
    }
  }
  const { count, error } = await sb.from('users').update({ balance: 1000 }).gte('id', '00000000-0000-0000-0000-000000000000').select('id', { count: 'exact', head: true })
  if (error) return `❌ შეცდომა: ${error.message}`
  return `💰 <b>ბალანსები დარესეტდა</b>\n\n${count || 0} მომხმარებლის ბალანსი → 1,000 ქულა`
}

// ── MAIN HANDLER ─────────────────────────────────────────────

// ═══════════════════════════════ F1 კომანდები ═══════════════════════════════
const CLOUDBET_API_KEY = Deno.env.get('CLOUDBET_API_KEY') || ''
const CB_BASE = 'https://sports-api.cloudbet.com/pub/v2/odds'

function f1SlugToName(slug: string): string {
  return slug.replace(/^s-/, '').replace(/-/g, ' ').trim().toLowerCase()
}
function f1Deaccent(s: string): string {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
}

async function latestF1Race(onlyUpcoming = false): Promise<any> {
  let q = sb.from('f1_races').select('id,name,status,completed_at').order('id', { ascending: false }).limit(1)
  if (onlyUpcoming) q = sb.from('f1_races').select('id,name,status,completed_at').eq('status', 'upcoming').order('id', { ascending: false }).limit(1)
  const { data } = await q
  return data && data[0] ? data[0] : null
}

// settle/result-ისთვის: ის upcoming რბოლა, რომლის race-market-ის start_time უკვე
// გასულია (დასამუშავებელი). თუ ასეთი არაა, უახლესი upcoming. ასე settle/result
// ახალ, ჯერ-არ-დაწყებულ რბოლას აღარ მოხვდება (#13).
async function raceDueForSettlement(): Promise<any> {
  const { data: races } = await sb.from('f1_races')
    .select('id,name,status,completed_at,f1_markets(kind,start_time)')
    .eq('status', 'upcoming').order('id', { ascending: false })
  if (!races || !races.length) return null
  const now = Date.now()
  const due = races.find((r: any) => {
    const rm = (r.f1_markets || []).find((m: any) => m.kind === 'race')
    return rm && rm.start_time && new Date(rm.start_time).getTime() <= now
  })
  const pick = due || races[0]
  const pickRm = (pick.f1_markets || []).find((m: any) => m.kind === 'race')
  return { id: pick.id, name: pick.name, status: pick.status, completed_at: pick.completed_at, raceStartTime: pickRm?.start_time || null }
}

// ESPN event-ის race competition-ის თარიღი (abbreviation "Race"); fallback — event-ის თარიღი
function espnRaceCompDate(ev: any): string | null {
  const c = (ev.competitions || []).find((x: any) => (x.type?.abbreviation || '').toLowerCase() === 'race')
  return c?.date || ev.date || null
}


const ESPN_F1 = 'https://site.web.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard'
const SEASON = new Date().getUTCFullYear()   // მიმდინარე წელი — ხელით ცვლა არ სჭირდება

// ESPN-იდან მომდევნო F1 რბოლის შექმნა (OpenF1 401-ს აბრუნებს — ეს მისი ჩამნაცვლებელია)

// ── აქტიური (pending) ბილეთები — UFC ──
async function cmdActiveTickets(chatId: number): Promise<string> {
  const { data: tickets } = await sb.from('tickets')
    .select('id,user_id,stake,potential_win,type,status').eq('status', 'pending').order('user_id')
  if (!tickets || !tickets.length) return '🎫 აქტიური UFC ბილეთი არ არის'

  // მომხმარებლების ნიკები
  const uids = [...new Set(tickets.map(t => t.user_id))]
  const { data: users } = await sb.from('users').select('id,nick').in('id', uids)
  const nick: Record<string, string> = {}
  for (const u of users || []) nick[u.id] = u.nick || '—'

  // selections თითო ბილეთზე (მებრძოლი + kind)
  const tids = tickets.map(t => t.id)
  const { data: sels } = await sb.from('ticket_selections')
    .select('ticket_id,picked_fighter,fight:fights!fight_id(red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name))').in('ticket_id', tids)
  const byTicket: Record<number, string[]> = {}
  for (const s of sels || []) {
    const f: any = s.fight
    const pick = s.picked_fighter === 'red' ? f?.red?.name : f?.blue?.name
    ;(byTicket[s.ticket_id] = byTicket[s.ticket_id] || []).push(pick || '—')
  }

  // ჯგუფება მომხმარებლის მიხედვით
  const byUser: Record<string, any[]> = {}
  for (const t of tickets) (byUser[t.user_id] = byUser[t.user_id] || []).push(t)

  let totalStake = 0
  const lines: string[] = []
  for (const uid of Object.keys(byUser)) {
    const uts = byUser[uid]
    lines.push(`\n👤 <b>${nick[uid]}</b> — ${uts.length} ბილეთი`)
    for (const t of uts) {
      totalStake += t.stake || 0
      const picks = (byTicket[t.id] || []).join(', ')
      const kind = t.type === 'express' ? 'ექსპრესი' : 'სინგლი'
      lines.push(`  🎫 #${t.id} (${kind}) — ${t.stake} → ${t.potential_win}\n     ${picks}`)
    }
  }
  return `🎫 <b>UFC აქტიური ბილეთები</b>\n\nსულ: <b>${tickets.length}</b> ბილეთი | ${Object.keys(byUser).length} მომხმარებელი | ჯამური ფსონი: <b>${totalStake}</b>\n${lines.join('\n')}`
}

// ── აქტიური (pending) ბილეთები — F1 ──
async function cmdF1ActiveTickets(chatId: number): Promise<string> {
  const { data: tickets } = await sb.from('f1_tickets')
    .select('id,user_id,stake,potential_win,type,status').eq('status', 'pending').order('user_id')
  if (!tickets || !tickets.length) return '🎫 აქტიური F1 ბილეთი არ არის'

  const uids = [...new Set(tickets.map(t => t.user_id))]
  const { data: users } = await sb.from('users').select('id,nick').in('id', uids)
  const nick: Record<string, string> = {}
  for (const u of users || []) nick[u.id] = u.nick || '—'

  const tids = tickets.map(t => t.id)
  const { data: sels } = await sb.from('f1_selections')
    .select('ticket_id,driver:f1_drivers!driver_id(name),market:f1_markets!market_id(kind)').in('ticket_id', tids)
  const byTicket: Record<number, string[]> = {}
  const KIND: Record<string, string> = { race: 'რბოლა', quali: 'კვალიფ.', fastest_lap: 'სწრ.წრე', sprint: 'სპრინტი', sprint_quali: 'სპრ.კვალ.' }
  for (const s of sels || []) {
    const d: any = s.driver, m: any = s.market
    ;(byTicket[s.ticket_id] = byTicket[s.ticket_id] || []).push(`${d?.name || '—'} (${KIND[m?.kind] || m?.kind || '—'})`)
  }

  const byUser: Record<string, any[]> = {}
  for (const t of tickets) (byUser[t.user_id] = byUser[t.user_id] || []).push(t)

  let totalStake = 0
  const lines: string[] = []
  for (const uid of Object.keys(byUser)) {
    const uts = byUser[uid]
    lines.push(`\n👤 <b>${nick[uid]}</b> — ${uts.length} ბილეთი`)
    for (const t of uts) {
      totalStake += t.stake || 0
      const picks = (byTicket[t.id] || []).join(', ')
      const kind = t.type === 'express' ? 'ექსპრესი' : 'სინგლი'
      lines.push(`  🎫 #${t.id} (${kind}) — ${t.stake} → ${t.potential_win}\n     ${picks}`)
    }
  }
  return `🎫 <b>F1 აქტიური ბილეთები</b>\n\nსულ: <b>${tickets.length}</b> ბილეთი | ${Object.keys(byUser).length} მომხმარებელი | ჯამური ფსონი: <b>${totalStake}</b>\n${lines.join('\n')}`
}

async function cmdF1CreateEvent(chatId: number): Promise<string> {
  let cal: any
  try {
    const r = await fetch(`${ESPN_F1}?dates=${SEASON}`, { signal: AbortSignal.timeout(15000) })
    cal = await r.json()
  } catch (e) { return `❌ ESPN-თან კავშირი ვერ მოხერხდა: ${(e as Error).message}` }
  const events = (cal.events || []).filter((e: any) => e.status?.type?.state === 'pre')
  if (!events.length) return '📭 ESPN-ზე მომავალი F1 რბოლა ვერ მოიძებნა'
  events.sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())
  const ev = events[0]
  const raceName = ev.name
  const location = ev.circuit?.address?.country || ev.circuit?.place?.country || null

  const { data: exist } = await sb.from('f1_races').select('id,status').ilike('name', raceName).maybeSingle()
  if (exist) return `ℹ️ "${raceName}" უკვე ბაზაშია (id ${exist.id}, ${exist.status}).`

  const { data: race, error: rErr } = await sb.from('f1_races')
    .insert({ name: raceName, location, season: SEASON, status: 'upcoming' })
    .select('id').maybeSingle()
  if (rErr || !race) return `❌ რბოლის შექმნა ვერ მოხერხდა: ${rErr?.message || 'უცნობი'}`

  const comps = ev.competitions || []
  const compTime = (test: (a: string) => boolean) => {
    const c = comps.find((x: any) => test((x.type?.abbreviation || x.type?.text || '').toLowerCase()))
    return c?.date || null
  }
  // სპრინტ-weekend? ESPN აღნიშნავს SS (sprint quali) + SR (sprint race)
  const isSprint = comps.some((x: any) => {
    const a = (x.type?.abbreviation || x.type?.text || '').toLowerCase()
    return a === 'ss' || a === 'sr' || a.includes('sprint')
  })

  // markets: quali + race + fastest_lap ყოველთვის; sprint-ის ორი — თუ სპრინტ-weekend-ია
  const marketDefs: any[] = [
    { kind: 'quali',       start_time: compTime(a => a.includes('qual') && !a.includes('ss')) },
    { kind: 'race',        start_time: compTime(a => a === 'race' || (a.includes('race') && !a.includes('sprint') && a !== 'sr')) },
    { kind: 'fastest_lap', start_time: compTime(a => a === 'race' || a.includes('race')) },
  ]
  if (isSprint) {
    marketDefs.push({ kind: 'sprint_quali', start_time: compTime(a => a === 'ss' || a.includes('sprint') && a.includes('qual')) })
    marketDefs.push({ kind: 'sprint',       start_time: compTime(a => a === 'sr' || (a.includes('sprint') && !a.includes('qual'))) })
  }

  const { data: mkts, error: mErr } = await sb.from('f1_markets')
    .insert(marketDefs.map(d => ({ race_id: race.id, kind: d.kind, start_time: d.start_time, status: 'upcoming', is_voided: false })))
    .select('id,kind')
  if (mErr || !mkts) return `⚠️ რბოლა შეიქმნა (id ${race.id}), მაგრამ markets ვერ ჩაიწერა: ${mErr?.message}`

  // ყველა მძღოლი entry-ებად თითო market-ში — price=null (კოეფი დაკეტილი),
  // is_enabled=false (ფსონი ვერ დაიდება სანამ კოეფი არ ჩაიწერება), მაგრამ საიტზე ჩანან
  const { data: drivers } = await sb.from('f1_drivers').select('id')
  if (drivers && drivers.length) {
    const entries: any[] = []
    for (const m of mkts) for (const d of drivers)
      entries.push({ market_id: m.id, driver_id: d.id, price: null, is_enabled: false })
    const { error: eErr } = await sb.from('f1_market_entries').insert(entries)
    if (eErr) return `⚠️ რბოლა+markets შეიქმნა, მაგრამ მძღოლები ვერ ჩაიწერა: ${eErr.message}`
  }

  const fmtT = (t: string | null) => t ? new Date(t).toLocaleString('ka-GE', { timeZone: 'Asia/Tbilisi' }) : '—'
  const mkList = mkts.map((m: any) => '• ' + m.kind).join('\n')
  return `🏎️ <b>F1 რბოლა შეიქმნა</b>\n\n<b>${raceName}</b>\n📍 ${location || '—'}\n${isSprint ? '⚡ სპრინტ-weekend\n' : ''}\n<b>ბაზრები:</b>\n${mkList}\n\n🕒 ქვალიფიკაცია: ${fmtT(compTime(a => a.includes('qual')))}\n🏁 რბოლა: ${fmtT(compTime(a => a === 'race'))}\n\n✅ ${drivers?.length || 0} მძღოლი ჩაიწერა (კოეფები დაკეტილია)`
}

async function cmdF1Status(chatId: number): Promise<string> {
  const race = await latestF1Race()
  if (!race) return '🏎️ ბაზაში რბოლა არ არის'
  const { data: markets } = await sb.from('f1_markets')
    .select('id,kind,status,start_time,is_voided,result_driver_id').eq('race_id', race.id).order('id')
  const { count: pend } = await sb.from('f1_tickets').select('id', { count: 'exact', head: true })
    .eq('race_id', race.id).eq('status', 'pending')
  const lines = (markets || []).map((m: any) => {
    const res = m.is_voided ? '⚖️ void' : (m.result_driver_id ? '✅ შედეგი ჩაწერილია' : (m.status === 'completed' ? 'completed' : '⏳'))
    const st = m.start_time ? new Date(m.start_time).toLocaleString('ka-GE', { timeZone: 'Asia/Tbilisi' }) : '—'
    return `• <b>${m.kind}</b> | ${st} | ${res}`
  }).join('\n')
  return `🏎️ <b>${race.name}</b> (${race.status})\n\n${lines || 'მარკეტები არ არის'}\n\n🎫 pending ბილეთი: ${pend || 0}`
}

async function cmdF1Odds(chatId: number): Promise<string> {
  if (!CLOUDBET_API_KEY) return '⚠️ CLOUDBET_API_KEY არ არის დაყენებული Edge Function-ზე.\nგაუშვი: <code>supabase secrets set CLOUDBET_API_KEY=...</code> და ფუნქცია თავიდან დარედეპლოიდე.'
  const race = await latestF1Race(true)
  if (!race) return '🏎️ upcoming რბოლა არ არის — კოეფების განახლება არაფერზეა'
  const { data: markets } = await sb.from('f1_markets').select('id,kind,cb_key').eq('race_id', race.id)
  const withKey = (markets || []).filter((m: any) => m.cb_key)
  if (!withKey.length) return `⚠️ ${race.name}-ის მარკეტებს cb_key არ აქვთ — Cloudbet-ზე ვერ მივაბამ`
  const { data: drivers } = await sb.from('f1_drivers').select('id,name')
  const byName: Record<string, any> = {}
  for (const d of drivers || []) byName[f1Deaccent(d.name)] = d
  const out: string[] = []
  for (const m of withKey) {
    try {
      const r = await fetch(`${CB_BASE}/competitions/${m.cb_key}`, { headers: { 'X-API-Key': CLOUDBET_API_KEY } })
      if (!r.ok) { out.push(`${m.kind}: ❌ Cloudbet ${r.status}`); continue }
      const d = await r.json()
      const ev = (d.events || [])[0]
      const mkt = ev && ev.markets && ev.markets['motorsport.outright.v3']
      const sels = mkt && mkt.submarkets && mkt.submarkets.default && mkt.submarkets.default.selections
      if (!sels) { out.push(`${m.kind}: კოეფები ვერ მოიძებნა`); continue }
      let matched = 0
      for (const s of sels) {
        if (s.outcome === 's-the-field') continue
        const drv = byName[f1Deaccent(f1SlugToName(s.outcome))]
        if (!drv) continue
        await sb.from('f1_market_entries').upsert({
          market_id: m.id, driver_id: drv.id, price: s.price, probability: s.probability,
          is_enabled: s.status === 'SELECTION_ENABLED', updated_at: new Date().toISOString(),
        }, { onConflict: 'market_id,driver_id' })
        matched++
      }
      out.push(`${m.kind}: ✅ ${matched} კოეფი განახლდა`)
    } catch (e) { out.push(`${m.kind}: ❌ ${(e as Error).message}`) }
  }
  return `📊 <b>F1 კოეფები — ${race.name}</b>\n\n${out.join('\n')}`
}

// ხელით შედეგის ჩაწერა: "f1 შედეგი race 1" (kind + მძღოლის ნომერი) — OpenF1-ის ჩამნაცვლებელი

// ESPN-ის competition ამ kind-ისთვის, scripts/f1-auto.js-ის espnComp-ის სარკე (იგივე წესი, იგივე abbreviation-ები)
// ESPN abbreviation-ები: race="Race", qual="Qualifying", sr="Sprint", ss="Sprint Shootout/Qualifying"
function espnComp(ev: any, kind: string): any {
  const comps = ev.competitions || []
  const abbr = (c: any) => (c.type?.abbreviation || '').toLowerCase()
  const txt  = (c: any) => (c.type?.text || c.type?.abbreviation || '').toLowerCase()

  if (kind === 'race' || kind === 'fastest_lap') {
    // fastest lap რბოლის დროზე დგინდება, race competition-ს ვიყენებთ
    return comps.find((c: any) => abbr(c) === 'race' || (txt(c).includes('race') && !txt(c).includes('sprint')))
  }
  if (kind === 'quali') {
    // ჩვეულებრივი კვალიფიკაცია, არა sprint shootout
    return comps.find((c: any) => (abbr(c) === 'qual' || txt(c).includes('qualif')) && !txt(c).includes('sprint') && !txt(c).includes('shootout'))
  }
  if (kind === 'sprint') {
    // sprint race (არა shootout/qualifying)
    return comps.find((c: any) => abbr(c) === 'sr' || (txt(c).includes('sprint') && !txt(c).includes('shootout') && !txt(c).includes('qualif')))
  }
  if (kind === 'sprint_quali') {
    // sprint shootout / sprint qualifying
    return comps.find((c: any) => abbr(c) === 'ss' || txt(c).includes('shootout') || (txt(c).includes('sprint') && txt(c).includes('qualif')))
  }
  return null
}

// ESPN-იდან F1 შედეგების ავტომატური წამოღება — ხელით მძღოლის ნომრის შეყვანა აღარ სჭირდება.
// ESPN აბრუნებს race/quali გამარჯვებულს (winner:true), მას სახელით ვამთხვევთ f1_drivers-ს.
async function cmdF1ResultAuto(chatId: number): Promise<string> {
  const race = await raceDueForSettlement()
  if (!race) return '🏎️ დასამუშავებელი რბოლა ვერ მოიძებნა'

  // ESPN-ის კალენდრიდან ამ რბოლის ჩანაწერი (სახელით)
  let cal: any
  try {
    const r = await fetch(`${ESPN_F1}?dates=${SEASON}`, { signal: AbortSignal.timeout(15000) })
    cal = await r.json()
  } catch (e) { return `❌ ESPN-თან კავშირი ვერ მოხერხდა: ${(e as Error).message}` }

  // სახელით დამთხვევა (ESPN-ის სახელი DB-ს სახელს შეიძლება ოდნავ განსხვავდებოდეს)
  const norm = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '')   // deaccent: Hülkenberg→hulkenberg, Pérez→perez
  // სპონსორის პრეფიქსი მეორდება ("Qatar Airways" ×3, "Heineken" ×3 ...) → 2+ დამთხვევისას ვირჩევთ
  // race-market-ის start_time-ს ±5 დღეში უახლოესს; ვერცერთი → არაფერს ვწერთ (f1-auto.js espnMatchRace-ის სარკე)
  const nameMatches = (cal.events || []).filter((e: any) => norm(e.name).includes(norm(race.name).slice(0, 8)) || norm(race.name).includes(norm(e.name).slice(0, 8)))
  let espnEv: any = null
  if (nameMatches.length === 1) espnEv = nameMatches[0]
  else if (nameMatches.length > 1) {
    const target = race.raceStartTime ? new Date(race.raceStartTime).getTime() : NaN
    let bestDiff = Infinity
    if (Number.isFinite(target)) for (const e of nameMatches) {
      const diff = Math.abs(new Date(espnRaceCompDate(e) || '').getTime() - target)
      if (Number.isFinite(diff) && diff <= 5 * 86400000 && diff < bestDiff) { espnEv = e; bestDiff = diff }
    }
    if (!espnEv) return `⚠️ ESPN-ზე "${race.name}" ცალსახად ვერ დადგინდა (${nameMatches.length} რბოლა ემთხვევა სახელით, თარიღით ვერცერთი ±5 დღეში) — არაფერი ჩაწერილა.\nშედეგი ხელით: <b>f1 შედეგი race [ნომერი]</b>`
  }
  if (!espnEv) return `⚠️ ESPN-ზე "${race.name}" ვერ მოიძებნა — შედეგი ხელით: <b>f1 შედეგი race [ნომერი]</b>`

  // DB მძღოლები სახელით ძებნისთვის
  const { data: drivers } = await sb.from('f1_drivers').select('id,name')
  const dmap: Record<string, any> = {}
  for (const d of drivers || []) dmap[norm(d.name)] = d
  // deaccent: f1-auto.js-ის იგივენაირი, მაგრამ spaces-ს ინარჩუნებს (norm-ისგან განსხვავებით, რომელიც ჩაკრავს)
  const deaccent = (s: string) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  // f1-auto.js-ის findDrv-ის სარკე: ზუსტი სრული სახელი, მერე გვარით ზუსტი ტოკენი (არა substring);
  // ორაზროვანი (2+ დამთხვევა) ან 0 დამთხვევა → null, არაფერს ვანიჭებთ ცვდომით
  const findDrv = (espnName: string) => {
    if (dmap[norm(espnName)]) return dmap[norm(espnName)]
    const parts = deaccent(espnName || '').split(/\s+/)
      .map(w => w.replace(/[^a-z]/g, ''))
      .filter(w => w && !['jr', 'sr', 'ii', 'iii'].includes(w))
    const last = parts[parts.length - 1] || ''
    if (last.length < 4) return null
    const matches = (drivers || []).filter((d: any) => {
      const dParts = deaccent(d.name).split(/\s+/)
        .map((w: string) => w.replace(/[^a-z]/g, ''))
        .filter((w: string) => w && !['jr', 'sr', 'ii', 'iii'].includes(w))
      return dParts[dParts.length - 1] === last
    })
    return matches.length === 1 ? matches[0] : null
  }

  const { data: markets } = await sb.from('f1_markets')
    .select('id,kind,result_driver_id').eq('race_id', race.id)
  if (!markets || !markets.length) return `⚠️ ${race.name}-ს მარკეტები არ აქვს`

  const out: string[] = []
  for (const mkt of markets) {
    if (mkt.result_driver_id) { out.push(`${mkt.kind}: უკვე ჩაწერილია`); continue }
    // fastest_lap: ESPN scoreboard-ის winner flag = რბოლის გამარჯვებული, არა უსწრაფესი წრის ავტორი (f1-auto.js-ის იგივე წესი)
    if (mkt.kind === 'fastest_lap') { out.push(`${mkt.kind}: ხელით შესაყვანია (ESPN-ს არ აქვს): <b>f1 შედეგი fastest_lap [ნომერი]</b>`); continue }
    // ESPN competition ამ kind-ისთვის, scripts/f1-auto.js-ის espnComp-ის სარკე
    const comp = espnComp(espnEv, mkt.kind)
    if (!comp) { out.push(`${mkt.kind}: ESPN-ზე ვერ მოიძებნა`); continue }
    if (comp.status?.type?.state !== 'post') { out.push(`${mkt.kind}: ჯერ არ დასრულებულა`); continue }
    const winner = (comp.competitors || []).find((x: any) => x.winner) || (comp.competitors || [])[0]
    const wName = winner?.athlete?.displayName || winner?.athlete?.fullName
    const drv = wName ? findDrv(wName) : null
    if (!drv) { out.push(`${mkt.kind}: გამარჯვებული "${wName}" ბაზაში ვერ მოიძებნა`); continue }
    await sb.from('f1_markets').update({ result_driver_id: drv.id, status: 'completed' }).eq('id', mkt.id)
    out.push(`${mkt.kind}: 🏆 ${drv.name}`)
  }
  return `🏁 <b>${race.name} — ESPN შედეგები</b>\n\n${out.join('\n')}\n\nბილეთების დასათვლელად: <b>f1 settle</b>`
}

async function cmdF1Result(chatId: number, text: string): Promise<string> {
  // გრძელი/სპეციფიკური ვარიანტები პირველად — თორემ "sprint_quali 5"-ში "quali" დაემთხვეოდა და quali მარკეტს გადაეწერებოდა
  const m = text.match(/\b(sprint_quali|sprint|race|quali|fastest_lap)\s+(\d{1,2})/)
  if (!m) return '📝 ფორმატი: <b>f1 შედეგი race 1</b>\n(kind: race / quali / sprint / sprint_quali / fastest_lap, მერე გამარჯვებული მძღოლის ნომერი)\n\nმძღოლების ნომრები: <b>f1 მძღოლები</b>'
  const kind = m[1], num = parseInt(m[2])
  const race = await raceDueForSettlement()
  if (!race) return '🏎️ რბოლა ვერ მოიძებნა'
  const { data: mkt } = await sb.from('f1_markets').select('id,kind,result_driver_id').eq('race_id', race.id).eq('kind', kind).maybeSingle()
  if (!mkt) return `⚠️ ${race.name}-ს "${kind}" მარკეტი არ აქვს`
  // უკვე ჩაწერილს არ ვაწერთ ზედ (cmdF1ResultAuto-ის მსგავსად)
  if (mkt.result_driver_id) {
    const { data: cur } = await sb.from('f1_drivers').select('name,car_number').eq('id', mkt.result_driver_id).maybeSingle()
    return `⛔ <b>${race.name}</b> — ${kind}: შედეგი უკვე ჩაწერილია (${cur ? `${cur.name}${cur.car_number != null ? ` #${cur.car_number}` : ''}` : `driver id ${mkt.result_driver_id}`}). არაფერი შეცვლილა.`
  }
  const { data: drv } = await sb.from('f1_drivers').select('id,name').eq('car_number', num).maybeSingle()
  if (!drv) return `⚠️ მძღოლი #${num} ბაზაში ვერ მოიძებნა`
  await sb.from('f1_markets').update({ result_driver_id: drv.id, status: 'completed' }).eq('id', mkt.id)
  return `🏆 <b>${race.name}</b> — ${kind}: გამარჯვებული <b>${drv.name}</b> (#${num})\n\nბილეთების დასათვლელად: <b>f1 settle</b>`
}

async function cmdF1Drivers(chatId: number): Promise<string> {
  const { data } = await sb.from('f1_drivers').select('car_number,name').order('car_number')
  if (!data || !data.length) return 'მძღოლები ვერ მოიძებნა'
  return '🏎️ <b>მძღოლები</b>\n\n' + data.map((d: any) => `#${d.car_number ?? '—'} ${d.name}`).join('\n')
}

async function cmdF1Settle(chatId: number): Promise<string> {
  const race = await raceDueForSettlement()
  if (!race) return '🏎️ რბოლა ვერ მოიძებნა'
  const { data: res, error } = await sb.rpc('settle_f1_race_tickets', { p_race_id: race.id })
  if (error || !res?.ok) return `❌ F1 settlement ჩავარდა: ${res?.error || error?.message || 'უცნობი'}`
  let tail = ''
  // ყველა მარკეტი დასრულებულია → რბოლა completed + ბალანსების reset (f1-auto.js-ის ლოგიკის სარკე)
  const { data: mkts } = await sb.from('f1_markets').select('status,is_voided').eq('race_id', race.id)
  const allDone = (mkts || []).length > 0 && (mkts || []).every((x: any) => x.status === 'completed' || x.is_voided)
  if (allDone && race.status !== 'completed') {
    const patch: any = { status: 'completed' }
    if (!race.completed_at) patch.completed_at = new Date().toISOString()
    await sb.from('f1_races').update(patch).eq('id', race.id)
    const { data: rr } = await sb.rpc('f1_reset_balances', { p_completed_race_id: race.id })
    tail = `\n\n✅ რბოლა → completed\n💰 F1 ბალანსები → 1,000 (${rr?.reset || 0} მომხმარებელი)`
  }
  return `🏁 <b>F1 Settlement — ${race.name}</b>\n\n✅ ${res.won} მოგებული\n❌ ${res.lost} წაგებული\n⏭ ${res.skipped} გამოტოვებული${res.voided > 0 ? `\n↩️ ${res.voided} void` : ''}${tail}`
}

async function cmdF1Reset(chatId: number, force = false): Promise<string> {
  if (!force) {
    const { data: up } = await sb.from('f1_races').select('id').eq('status', 'upcoming')
    const ids = (up || []).map((r: any) => r.id)
    if (ids.length) {
      const { count } = await sb.from('f1_tickets').select('id', { count: 'exact', head: true }).in('race_id', ids).eq('status', 'pending')
      if ((count || 0) > 0) return `⛔ upcoming რბოლაზე ${count} pending ბილეთია.\nთუ მაინც გინდა: <b>f1 reset force</b>`
    }
  }
  const race = await latestF1Race()
  const { data: r, error } = await sb.rpc('f1_reset_balances', { p_completed_race_id: race ? race.id : 0 })
  if (error || !r?.ok) return `❌ შეცდომა: ${r?.error || error?.message}`
  return `💰 <b>F1 ბალანსები დარესეტდა</b>\n\n${r.reset || 0} მომხმარებელი → 1,000${r.deducted_users ? `\n${r.deducted_users}-ს pending ჩამოეჭრა` : ''}`
}

async function cmdF1Full(chatId: number): Promise<string> {
  await sendMsg(chatId, '⏳ F1 სრული ციკლი...')
  const odds = await cmdF1Odds(chatId)
  await sendMsg(chatId, odds)
  const settle = await cmdF1Settle(chatId)
  await sendMsg(chatId, settle)
  return await cmdF1Status(chatId)
}

// ═══════════════════════════════ NBA კომანდები ═══════════════════════════════
// nba-auto.js-ის სარკე: ID-ით matching, კოეფის timestamp მხოლოდ წარმატებაზე,
// completed თამაშებს არასდროს ვეხებით.

const ESPN_NBA = 'https://site.web.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard'

function espnDateStr(d: Date): string { return d.toISOString().slice(0, 10).replace(/-/g, '') }

// ESPN scoreboard დღე-დღე (dates=YYYYMMDD), from..to ჩათვლით, event id-ით გაერთიანებული.
// ESPN-ი ~2026-09-15-დან dates=FROM-TO range-ს 400-ით უარყოფს; ერთდღიანი მუშაობს
// (თვიური dates=YYYYMM 100 event-ზე იჭრება). ცალკეული დღის შეცდომა არ აჩერებს; ყველა დღე თუ ჩავარდა → throw.
// (scripts/nba-auto.js fetchEspnDays / scripts/soccer-auto.js fetchWindow-ის სარკე)
async function espnFetchDays(baseUrl: string, from: Date, to: Date, extra = ''): Promise<{ events: any[]; failedDays: string[] }> {
  const days: string[] = []
  for (let t = from.getTime(); espnDateStr(new Date(t)) <= espnDateStr(to); t += 86400000) days.push(espnDateStr(new Date(t)))
  const events: any[] = [], seen = new Set<string>(), failedDays: string[] = []
  let lastErr = ''
  const BATCH = 6
  for (let i = 0; i < days.length; i += BATCH) {
    const res = await Promise.all(days.slice(i, i + BATCH).map(async (d) => {
      try {
        const r = await fetch(`${baseUrl}?dates=${d}${extra}`, { signal: AbortSignal.timeout(15000) })
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return { d, j: await r.json() }
      } catch (e) { return { d, err: (e as Error).message } }
    }))
    for (const x of res as any[]) {
      if (x.err) { failedDays.push(x.d); lastErr = x.err; continue }
      for (const ev of (x.j.events || [])) if (!seen.has(String(ev.id))) { seen.add(String(ev.id)); events.push(ev) }
    }
  }
  if (failedDays.length === days.length) throw new Error(`${days.length}-ვე დღე ჩავარდა (${lastErr})`)
  return { events, failedDays }
}
function tbTime(t: string | null): string {
  return t ? new Date(t).toLocaleString('ka-GE', { timeZone: 'Asia/Tbilisi', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'
}
function nbaTeamMatch(a: string, b: string): number {
  const na = (a || '').trim().toLowerCase(), nb = (b || '').trim().toLowerCase()
  if (na && na === nb) return 2
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, ' ').trim().split(/\s+/).filter(Boolean)
  const wa = norm(a || ''), wb = norm(b || '')
  let m = 0
  for (const w of wa) if (wb.some(x => x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4)))) m++
  return m / Math.max(wa.length, wb.length, 1)
}

async function cmdNbaStatus(chatId: number): Promise<string> {
  const nowIso = new Date().toISOString()
  const { data: up } = await sb.from('nba_games')
    .select('home_team,away_team,home_odds,away_odds,start_time')
    .eq('status', 'upcoming').eq('is_voided', false).gt('start_time', nowIso)
    .order('start_time').limit(10)
  const { data: live } = await sb.from('nba_games')
    .select('home_team,away_team').eq('status', 'upcoming').eq('is_voided', false).lte('start_time', nowIso)
  const { count: pending } = await sb.from('nba_tickets')
    .select('id', { count: 'exact', head: true }).eq('status', 'pending')

  let out = '🏀 <b>NBA სტატუსი</b>\n'
  if (live && live.length) out += `\n🔴 მიმდინარე: ${live.map((g: any) => `${g.away_team} @ ${g.home_team}`).join('; ')}\n`
  if (up && up.length) {
    out += '\n<b>მომდევნო თამაშები (Tbilisi):</b>\n'
    out += up.map((g: any) => `• ${tbTime(g.start_time)} — ${g.away_team} @ ${g.home_team}${g.home_odds ? ` (${g.away_odds}/${g.home_odds})` : ' (კოეფი არაა)'}`).join('\n')
  } else if (!live?.length) {
    out += '\n📭 დაგეგმილი თამაში არ არის (off-season?)'
  }
  out += `\n\n🎫 pending ბილეთი: ${pending || 0}`
  return out
}

async function cmdNbaOdds(chatId: number): Promise<string> {
  if (!ODDS_API_KEY) return '⚠️ ODDS_API_KEY არ არის'
  const nowIso = new Date().toISOString()
  const winIso = new Date(Date.now() + 72 * 3600000).toISOString()
  const { data: games } = await sb.from('nba_games')
    .select('id,home_team,away_team').eq('status', 'upcoming').eq('is_voided', false)
    .gt('start_time', nowIso).lt('start_time', winIso)
  if (!games || !games.length) return '📭 კოეფებისთვის თამაში არ არის (72სთ ფანჯარა)'

  let oddsData: any
  try {
    const r = await fetch(`https://api.the-odds-api.com/v4/sports/basketball_nba/odds/?apiKey=${ODDS_API_KEY}&regions=eu&markets=h2h&oddsFormat=decimal`)
    if (!r.ok) return `❌ Odds API: HTTP ${r.status}`
    oddsData = await r.json()
  } catch (e) { return `❌ Odds API: ${(e as Error).message}` }

  let updated = 0
  for (const g of games) {
    let best: any = null, bestScore = 0
    for (const og of oddsData) {
      const s = nbaTeamMatch(og.home_team, g.home_team) + nbaTeamMatch(og.away_team, g.away_team)
      if (s > bestScore) { bestScore = s; best = og }
    }
    if (bestScore < 2.0 || !best) continue
    const preferred = ['pinnacle', 'betonlineag', 'betsson', 'nordicbet', 'coolbet']
    let bm: any = null
    for (const key of preferred) { bm = best.bookmakers?.find((b: any) => b.key === key); if (bm) break }
    if (!bm) bm = best.bookmakers?.[0]
    const h2h = bm?.markets?.find((m: any) => m.key === 'h2h')
    if (!h2h) continue
    const ho = h2h.outcomes.find((o: any) => nbaTeamMatch(o.name, g.home_team) >= 1)?.price
    const ao = h2h.outcomes.find((o: any) => nbaTeamMatch(o.name, g.away_team) >= 1)?.price
    if (!ho || !ao) continue
    await sb.from('nba_games').update({
      home_odds: Math.round(ho * 100) / 100,
      away_odds: Math.round(ao * 100) / 100,
      odds_updated_at: new Date().toISOString(),
    }).eq('id', g.id)
    updated++
  }
  return `📊 <b>NBA კოეფები</b>\n\n${updated}/${games.length} თამაში განახლდა`
}

async function cmdNbaResults(chatId: number): Promise<string> {
  const nowIso = new Date().toISOString()
  const { data: started } = await sb.from('nba_games')
    .select('id,espn_event_id,home_team,away_team,start_time')
    .eq('status', 'upcoming').eq('is_voided', false).lte('start_time', nowIso)
  if (!started || !started.length) return '📭 დაწყებული/დასამუშავებელი თამაში არ არის'

  // lookback cap 14 დღე (nba-auto.js-ის მსგავსად) — დღე-დღე fetch-ზე „გაჭედილმა" თამაშმა ასობით request არ გამოიწვიოს
  const minComputed = Math.min(...started.map((g: any) => new Date(g.start_time).getTime())) - 86400000
  const minStart = new Date(Math.max(minComputed, Date.now() - 14 * 86400000))
  const maxD = new Date(Date.now() + 86400000)
  let events: any[], failedDays: string[]
  try { ({ events, failedDays } = await espnFetchDays(ESPN_NBA, minStart, maxD, '&limit=200')) }
  catch (e) { return `❌ ESPN: ${(e as Error).message}` }

  const byId = new Map(events.map((ev: any) => [String(ev.id), ev]))
  let written = 0, lines: string[] = []
  for (const g of started) {
    const ev: any = byId.get(g.espn_event_id)
    if (!ev || !ev.status?.type?.completed) continue
    const comp = ev.competitions?.[0]
    const winnerComp = comp?.competitors?.find((c: any) => c.winner === true)
    if (!winnerComp) { lines.push(`⚠ ${g.away_team} @ ${g.home_team}: winner ვერ დადგინდა`); continue }
    const side = winnerComp.homeAway === 'home' ? 'home' : 'away'
    const { error } = await sb.from('nba_games').update({ status: 'completed', result_winner: side }).eq('id', g.id)
    if (!error) { written++; lines.push(`🏆 ${g.away_team} @ ${g.home_team} → ${side === 'home' ? g.home_team : g.away_team}`) }
  }

  let tail = ''
  if (written > 0) {
    const { data: res, error } = await sb.rpc('settle_nba_tickets')
    if (error || !res?.ok) tail = `\n\n🚨 Settlement ჩავარდა: ${res?.error || error?.message}`
    else tail = `\n\n🏁 Settlement: ✅${res.won} ❌${res.lost}${res.voided > 0 ? ` ↩️${res.voided}` : ''} ⏭${res.skipped}`
  }
  const warn = failedDays.length ? `\n\n⚠ ESPN: ${failedDays.length} დღე ვერ წამოვიდა (${failedDays.join(', ')}) — ამ დღეების თამაშები გამოტოვდა, თავიდან სცადე` : ''
  return `🏀 <b>NBA შედეგები</b>\n\n${lines.length ? lines.join('\n') : 'ახალი დასრულებული არ არის'}${tail}${warn}`
}

async function cmdNbaSettle(chatId: number): Promise<string> {
  const { data: res, error } = await sb.rpc('settle_nba_tickets')
  if (error || !res?.ok) return `❌ NBA settlement ჩავარდა: ${res?.error || error?.message || 'უცნობი'}`
  return `🏁 <b>NBA Settlement</b>\n\n✅ ${res.won} მოგებული\n❌ ${res.lost} წაგებული${res.voided > 0 ? `\n↩️ ${res.voided} void` : ''}\n⏭ ${res.skipped} ელოდება`
}

async function cmdNbaReset(chatId: number, force: boolean): Promise<string> {
  if (!force) {
    const { count } = await sb.from('nba_tickets')
      .select('id', { count: 'exact', head: true }).eq('status', 'pending')
    if ((count || 0) > 0) return `⛔ ${count} pending NBA ბილეთია.\nჯერ <b>nba settle</b>, ან ძალით: <b>nba reset force</b>\n(რესეტი იდემპოტენტურია — pending stake-ები ისევ ჩამოიჭრება)`
  }
  const { data: res, error } = await sb.rpc('nba_reset_balances')
  if (error || !res?.ok) return `❌ შეცდომა: ${res?.error || error?.message}`
  return `💰 <b>NBA ბალანსები დარესეტდა</b>\n\n${res.reset} მომხმარებელი → 1,000${res.deducted_users ? `\n${res.deducted_users}-ს pending ჩამოეჭრა` : ''}`
}

async function cmdNbaActiveTickets(chatId: number): Promise<string> {
  const { data: tickets } = await sb.from('nba_tickets')
    .select('id,stake,total_odds,potential_win,type,placed_at,users(nick),nba_selections(picked_side,odds,nba_games(home_team,away_team,home_abbr,away_abbr))')
    .eq('status', 'pending').order('placed_at', { ascending: false }).limit(20)
  if (!tickets || !tickets.length) return '📭 აქტიური NBA ბილეთი არ არის'
  const lines = tickets.map((t: any) => {
    const sels = (t.nba_selections || []).map((s: any) => {
      const g = s.nba_games
      const pick = s.picked_side === 'home' ? (g?.home_abbr || g?.home_team) : (g?.away_abbr || g?.away_team)
      return `${g?.away_abbr || g?.away_team}@${g?.home_abbr || g?.home_team}→${pick}(${s.odds})`
    }).join(', ')
    return `• <b>${t.users?.nick || '?'}</b> — ${t.stake} @ ${t.total_odds} → ${t.potential_win}\n  ${sels}`
  })
  return `🎫 <b>აქტიური NBA ბილეთები (${tickets.length})</b>\n\n${lines.join('\n')}`
}

// ============================== FOOTBALL (6 ლიგა) ==============================
// DB: soccer_* (ავსებს soccer-auto.js). ბრძანებები თითო ლიგაზე: laliga / epl / seriea / bundesliga / ligue1 / ucl
const FB_LEAGUES: Record<string, { name: string; slug: string; aliases: string[] }> = {
  esp1: { name: 'La Liga',          slug: 'esp.1',          aliases: ['laliga', 'la liga', 'ლალიგა'] },
  eng1: { name: 'Premier League',   slug: 'eng.1',          aliases: ['epl', 'premier', 'პრემიერ'] },
  ita1: { name: 'Serie A',          slug: 'ita.1',          aliases: ['seriea', 'serie a', 'სერია'] },
  ger1: { name: 'Bundesliga',       slug: 'ger.1',          aliases: ['bundesliga', 'ბუნდეს'] },
  fra1: { name: 'Ligue 1',          slug: 'fra.1',          aliases: ['ligue1', 'ligue 1', 'ლიგა 1', 'ლიგა1'] },
  ucl:  { name: 'Champions League', slug: 'uefa.champions', aliases: ['ucl', 'champions', 'ჩემპიონ'] },
}
type FbLeague = { code: string; name: string; slug: string; cmd: string; rest: string }
function matchFootballLeague(text: string): FbLeague | null {
  for (const code of Object.keys(FB_LEAGUES)) {
    const L = FB_LEAGUES[code]
    for (const k of [code, ...L.aliases]) {
      if (text === k || text === '/' + k || text.startsWith(k) || text.startsWith('/' + k)) {
        const esc = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        const rest = text.replace(new RegExp('^\\/?' + esc + '\\s*'), '')
        return { code, name: L.name, slug: L.slug, cmd: L.aliases[0], rest }
      }
    }
  }
  return null
}
async function fbActiveRound(league: string): Promise<any> {
  const { data } = await sb.from('soccer_rounds').select('id,round_no,name,status')
    .eq('league', league).eq('status', 'upcoming').order('id').limit(1)
  return (data && data[0]) || null
}
function fbPrice(mk: any, oc: string): string {
  const e = (mk?.soccer_market_entries || []).find((z: any) => z.outcome === oc)
  return (e && e.is_enabled && e.price != null) ? Number(e.price).toFixed(2) : '—'
}

async function cmdFbStatus(L: FbLeague): Promise<string> {
  const r = await fbActiveRound(L.code)
  if (!r) return `⚽️ <b>${L.name}</b>\n\n📭 აქტიური ტური არ არის.${L.code === 'ucl' ? ' (ჩემპიონთა ლიგა სექტემბრიდან იწყება)' : ''}\nავტომატიკა ტურს ~30 წუთში შექმნის.`
  const { data: matches } = await sb.from('soccer_matches')
    .select('home_team,away_team,kickoff,status').eq('round_id', r.id).eq('is_voided', false).order('kickoff')
  const { count: pending } = await sb.from('soccer_tickets')
    .select('id', { count: 'exact', head: true }).eq('league', L.code).eq('status', 'pending')
  const upcoming = (matches || []).filter((m: any) => m.status === 'upcoming')
  const done = (matches || []).filter((m: any) => m.status === 'completed')
  let out = `⚽️ <b>${L.name} — ${r.name || 'ტური ' + r.round_no}</b>\n`
  out += `\n📊 მატჩი: ${matches?.length || 0} (დასრულ.: ${done.length})`
  if (upcoming.length) {
    out += '\n\n<b>მომდევნო მატჩები (Tbilisi):</b>\n'
    out += upcoming.slice(0, 12).map((m: any) => `• ${tbTime(m.kickoff)} — ${m.home_team} — ${m.away_team}`).join('\n')
  }
  out += `\n\n🎫 pending ბილეთი: ${pending || 0}`
  return out
}

async function cmdFbOdds(L: FbLeague): Promise<string> {
  const r = await fbActiveRound(L.code)
  if (!r) return `⚽️ <b>${L.name}</b>\n\n📭 აქტიური ტური არ არის.`
  const { data: matches } = await sb.from('soccer_matches')
    .select('home_team,away_team,kickoff,status,soccer_markets(kind,line,soccer_market_entries(outcome,price,is_enabled))')
    .eq('round_id', r.id).eq('is_voided', false).eq('status', 'upcoming').order('kickoff')
  if (!matches || !matches.length) return `⚽️ <b>${L.name}</b>\n\n📭 მიმავალი მატჩი არ არის`
  const lines = matches.map((m: any) => {
    const mk = m.soccer_markets || []
    const x2 = mk.find((x: any) => x.kind === '1x2')
    const ou = mk.find((x: any) => x.kind === 'over_under')
    let s = `• ${tbTime(m.kickoff)} <b>${m.home_team} — ${m.away_team}</b>\n   1X2: ${fbPrice(x2, '1')} / ${fbPrice(x2, 'x')} / ${fbPrice(x2, '2')}`
    if (ou) s += `\n   ტოტალი ${ou.line}: ${fbPrice(ou, 'over')} / ${fbPrice(ou, 'under')}`
    return s
  })
  return `📊 <b>${L.name} — კოეფები</b>\n\n${lines.join('\n')}`
}

async function cmdFbEvent(L: FbLeague): Promise<string> {
  let events: any[]
  try {
    ({ events } = await espnFetchDays(`https://site.web.api.espn.com/apis/site/v2/sports/soccer/${L.slug}/scoreboard`,
      new Date(), new Date(Date.now() + 21 * 86400000)))
  } catch (e) { return `❌ ESPN: ${(e as Error).message}` }
  const evs = events.filter((e: any) => e.status?.type?.state === 'pre')
    .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime()).slice(0, 15)
  if (!evs.length) return `⚽️ <b>${L.name}</b>\n\n📭 ESPN-ზე მომავალი მატჩი არ ჩანს${L.code === 'ucl' ? ' — ჩემპიონთა ლიგა სექტემბრიდან იწყება.' : '.'}`
  const lines = evs.map((e: any) => {
    const c = e.competitions?.[0]
    const h = c?.competitors?.find((x: any) => x.homeAway === 'home')
    const a = c?.competitors?.find((x: any) => x.homeAway === 'away')
    return `• ${tbTime(e.date)} — ${h?.team?.displayName || '?'} — ${a?.team?.displayName || '?'}`
  })
  return `📥 <b>${L.name} — ESPN ფიქსტურები</b>\n\n${lines.join('\n')}\n\n<i>ავტომატიკა ამათგან ტურს თავად შექმნის.</i>`
}

async function cmdFbFixtures(L: FbLeague): Promise<string> {
  const r = await fbActiveRound(L.code)
  if (r) {
    const { data: matches } = await sb.from('soccer_matches')
      .select('home_team,away_team,kickoff,status,home_score,away_score,result')
      .eq('round_id', r.id).eq('is_voided', false).order('kickoff')
    if (matches && matches.length) {
      const lines = matches.map((m: any) => {
        const done = m.status === 'completed' && m.result
        const score = done ? ` — <b>${m.home_score}:${m.away_score}</b>` : ''
        return `• ${tbTime(m.kickoff)} — ${m.home_team} — ${m.away_team}${score}`
      })
      return `⚽️ <b>${L.name} — ${r.name || 'ტური ' + r.round_no}</b>\n\n${lines.join('\n')}`
    }
  }
  return await cmdFbEvent(L)   // აქტიური ტური არ არის → ESPN-იდან ვაჩვენოთ რა ხელმისაწვდომია
}

async function cmdFbResults(L: FbLeague): Promise<string> {
  const { data: matches } = await sb.from('soccer_matches')
    .select('home_team,away_team,home_score,away_score,result,kickoff,is_voided')
    .eq('league', L.code).eq('status', 'completed').order('kickoff', { ascending: false }).limit(15)
  if (!matches || !matches.length) return `⚽️ <b>${L.name}</b>\n\n📭 დასრულებული მატჩი ჯერ არ არის`
  const lines = matches.map((m: any) => m.is_voided
    ? `• ${m.home_team} — ${m.away_team}: ⚖️ ვოიდი`
    : `• ${m.home_team} <b>${m.home_score}:${m.away_score}</b> ${m.away_team} → ${m.result === '1' ? '1' : m.result === 'x' ? 'X' : '2'}`)
  return `🏆 <b>${L.name} — შედეგები</b>\n\n${lines.join('\n')}`
}

async function cmdFbSettle(L: FbLeague): Promise<string> {
  const r = await fbActiveRound(L.code)
  if (!r) return `⚽️ <b>${L.name}</b>\n\n📭 დასასეთლი აქტიური ტური არ არის`
  const { data: res, error } = await sb.rpc('settle_soccer_round', { p_round_id: r.id })
  if (error || !res?.ok) return `❌ settlement ჩავარდა: ${res?.error || error?.message || 'უცნობი'}`
  let out = `🏁 <b>${L.name} Settlement</b>\n\n✅ ${res.won} მოგებული\n❌ ${res.lost} წაგებული`
  if (res.voided > 0) out += `\n↩️ ${res.voided} void`
  out += `\n⏭ ${res.skipped} ელოდება`
  if (res.round_completed) out += `\n\n🎉 ტური დასრულდა — ბალანსი განულდა (1000).`
  return out
}

async function cmdFbReset(L: FbLeague, force: boolean): Promise<string> {
  if (!force) {
    const { count } = await sb.from('soccer_tickets')
      .select('id', { count: 'exact', head: true }).eq('league', L.code).eq('status', 'pending')
    if ((count || 0) > 0) return `⛔ ${count} pending ${L.name} ბილეთია.\nჯერ <b>${L.cmd} settle</b>, ან ძალით: <b>${L.cmd} reset force</b>`
  }
  const { data: res, error } = await sb.rpc('soccer_reset_round', { p_league: L.code, p_completed_round_id: 0 })
  if (error || !res?.ok) return `❌ შეცდომა: ${res?.error || error?.message}`
  return `💰 <b>${L.name} ბალანსები დარესეტდა</b>\n\n${res.reset} მომხმარებელი → 1,000${res.deducted_users ? `\n${res.deducted_users}-ს pending ჩამოეჭრა` : ''}`
}

async function cmdFbTickets(L: FbLeague): Promise<string> {
  const { data: tickets } = await sb.from('soccer_tickets')
    .select('id,stake,total_odds,type,placed_at,users(nick),soccer_selections(outcome,odds,soccer_markets!market_id(kind,line,soccer_matches!match_id(home_team,away_team,home_abbr,away_abbr)))')
    .eq('league', L.code).eq('status', 'pending').order('placed_at', { ascending: false }).limit(20)
  if (!tickets || !tickets.length) return `📭 აქტიური ${L.name} ბილეთი არ არის`
  const pick = (kind: string, oc: string, m: any, line: any) => {
    if (kind === 'over_under') return (oc === 'over' ? 'მეტი ' : 'ნაკლ. ') + (line ?? '')
    if (oc === '1') return m?.home_abbr || m?.home_team || '1'
    if (oc === 'x') return 'X'
    return m?.away_abbr || m?.away_team || '2'
  }
  const lines = tickets.map((t: any) => {
    const sels = (t.soccer_selections || []).map((s: any) => {
      const mk = s.soccer_markets, m = mk?.soccer_matches
      return `${m?.home_abbr || m?.home_team || '?'}-${m?.away_abbr || m?.away_team || '?'}→${pick(mk?.kind, s.outcome, m, mk?.line)}(${s.odds})`
    }).join(', ')
    const win = Math.round(Number(t.stake) * Number(t.total_odds))
    return `• <b>${t.users?.nick || '?'}</b> — ${t.stake} @ ${Number(t.total_odds).toFixed(2)} → ${win}\n  ${sels}`
  })
  return `🎫 <b>აქტიური ${L.name} ბილეთები (${tickets.length})</b>\n\n${lines.join('\n')}`
}


async function cmdFbAllStatus(): Promise<string> {
  let out = '⚽️ <b>ფეხბურთი — მიმოხილვა</b>\n'
  for (const code of Object.keys(FB_LEAGUES)) {
    const L = FB_LEAGUES[code]
    const r = await fbActiveRound(code)
    if (!r) { out += `\n• <b>${L.name}</b>: ტური არ არის`; continue }
    const { count: mc } = await sb.from('soccer_matches').select('id', { count: 'exact', head: true }).eq('round_id', r.id).eq('is_voided', false)
    const { count: pc } = await sb.from('soccer_tickets').select('id', { count: 'exact', head: true }).eq('league', code).eq('status', 'pending')
    out += `\n• <b>${L.name}</b>: ${r.name || 'ტური ' + r.round_no} — ${mc || 0} მატჩი, ${pc || 0} ბილეთი`
  }
  out += '\n\n<i>დეტალურად: მაგ. <b>laliga</b>, <b>laliga კოეფები</b>, <b>ucl გუნდები</b>.</i>'
  return out
}

async function cmdFbAllTickets(): Promise<string> {
  const { data: tickets } = await sb.from('soccer_tickets')
    .select('id,league,stake,total_odds,type,placed_at,users(nick)')
    .eq('status', 'pending').order('placed_at', { ascending: false }).limit(30)
  if (!tickets || !tickets.length) return '📭 აქტიური ფეხბურთის ბილეთი არ არის (არცერთ ლიგაზე)'
  const nameOf = (c: string) => FB_LEAGUES[c]?.name || c
  const lines = tickets.map((t: any) =>
    `• <b>${t.users?.nick || '?'}</b> [${nameOf(t.league)}] — ${t.stake} @ ${Number(t.total_odds).toFixed(2)} → ${Math.round(Number(t.stake) * Number(t.total_odds))} (${t.type})`)
  return `🎫 <b>ფეხბურთის აქტიური ბილეთები (${tickets.length})</b>\n\n${lines.join('\n')}\n\n<i>დეტალურად ლიგაზე: <b>laliga ბილეთები</b>, <b>ucl ბილეთები</b>…</i>`
}

// ── ბილეთების აქტივობა: ყველა აქტიური ("pending") ბილეთი, სამივე სპორტი ჯვარედინად ──
async function cmdTicketActivity(chatId: number): Promise<string> {
  const { data: ufcTix } = await sb.from('tickets').select('user_id').eq('status', 'pending')
  const { data: f1Tix } = await sb.from('f1_tickets').select('user_id').eq('status', 'pending')
  const { data: nbaTix } = await sb.from('nba_tickets').select('user_id').eq('status', 'pending')
  const { data: fbTix } = await sb.from('soccer_tickets').select('user_id,league').eq('status', 'pending')

  const grandTotal = (ufcTix?.length || 0) + (f1Tix?.length || 0) + (nbaTix?.length || 0) + (fbTix?.length || 0)
  if (!grandTotal) return '🎫 <b>ბილეთები</b>\n\nსულ: <b>0</b> აქტიური ბილეთი'

  const countBy = (rows: any[] | null) => {
    const m: Record<string, number> = {}
    for (const r of rows || []) m[r.user_id] = (m[r.user_id] || 0) + 1
    return m
  }
  const ufcCount = countBy(ufcTix)
  const f1Count = countBy(f1Tix)
  const nbaCount = countBy(nbaTix)
  const fbCount = countBy(fbTix)   // ფეხბურთი — ჯამში ყველა ლიგა
  // ფეხბურთი — თითო ლიგა ცალკე: league -> { user_id: count }
  const fbByLeague: Record<string, Record<string, number>> = {}
  for (const r of fbTix || []) {
    (fbByLeague[r.league] = fbByLeague[r.league] || {})
    fbByLeague[r.league][r.user_id] = (fbByLeague[r.league][r.user_id] || 0) + 1
  }

  // ვისაც მინიმუმ ერთი აქტიური ბილეთი აქვს (ნებისმიერ სპორტში, ფეხბურთის ჩათვლით)
  const ids = [...new Set([...Object.keys(ufcCount), ...Object.keys(f1Count), ...Object.keys(nbaCount), ...Object.keys(fbCount)])]

  const { data: users } = await sb.from('users').select('id,nick,balance').in('id', ids)
  const { data: f1Bal } = await sb.from('user_balances').select('user_id,balance').eq('sport', 'f1').in('user_id', ids)
  const { data: nbaBal } = await sb.from('user_balances').select('user_id,balance').eq('sport', 'nba').in('user_id', ids)
  const { data: fbBal } = await sb.from('user_balances').select('user_id,balance,sport').like('sport', 'soccer_%').in('user_id', ids)

  const f1BalMap: Record<string, number> = {}
  for (const b of f1Bal || []) f1BalMap[b.user_id] = b.balance
  const nbaBalMap: Record<string, number> = {}
  for (const b of nbaBal || []) nbaBalMap[b.user_id] = b.balance
  // ფეხბურთის ბალანსი: user_id -> { league: balance }
  const fbBalMap: Record<string, Record<string, number>> = {}
  for (const b of fbBal || []) {
    const lg = (b.sport as string).replace('soccer_', '')
    ;(fbBalMap[b.user_id] = fbBalMap[b.user_id] || {})[lg] = b.balance
  }

  const fbCodes = Object.keys(FB_LEAGUES)   // esp1, eng1, ... ucl (ჩვენების რიგი)

  const rows = (users || []).map((u: any) => {
    const uc = ufcCount[u.id] || 0
    const fc = f1Count[u.id] || 0
    const nc = nbaCount[u.id] || 0
    const bc = fbCount[u.id] || 0
    return { u, uc, fc, nc, bc, total: uc + fc + nc + bc }
  }).sort((a, b) => b.total - a.total)

  const lines: string[] = []
  for (const r of rows) {
    const f1b = f1BalMap[r.u.id]
    const nbab = nbaBalMap[r.u.id]
    let balStr = `UFC ${r.u.balance} · F1 ${f1b != null ? f1b : '—'} · NBA ${nbab != null ? nbab : '—'}`
    // ფეხბურთის ბალანსი — მხოლოდ იმ ლიგებზე, სადაც ამ იუზერს აქტიური ბილეთი აქვს (რომ არ გაბერდეს)
    const balBits: string[] = []
    for (const code of fbCodes) {
      if (fbByLeague[code]?.[r.u.id]) {
        const bal = fbBalMap[r.u.id]?.[code]
        balBits.push(`${FB_LEAGUES[code].name} ${bal != null ? bal : '—'}`)
      }
    }
    if (balBits.length) balStr += ' · ' + balBits.join(' · ')

    const parts: string[] = []
    if (r.uc) parts.push(`UFC — ${r.uc}`)
    if (r.fc) parts.push(`F1 — ${r.fc}`)
    if (r.nc) parts.push(`NBA — ${r.nc}`)
    for (const code of fbCodes) {
      const n = fbByLeague[code]?.[r.u.id]
      if (n) parts.push(`${FB_LEAGUES[code].name} — ${n}`)
    }
    lines.push(`👤 <b>${r.u.nick || '—'}</b>\n💰 ${balStr}\n🎫 აქტიური ბილეთი: <b>${r.total}</b>${parts.length ? '\n   ' + parts.join('\n   ') : ''}`)
  }

  // ── ჯამი სპორტების მიხედვით ──
  const sportSummary = (label: string, tickets: number, users: number): string | null => {
    if (!tickets) return null
    return `${label} — <b>${tickets}</b> ბილეთი · ${users} მომხმარებელი`
  }
  const summaryLines = [
    sportSummary('🥊 UFC', ufcTix?.length || 0, Object.keys(ufcCount).length),
    sportSummary('🏎️ F1', f1Tix?.length || 0, Object.keys(f1Count).length),
    sportSummary('🏀 NBA', nbaTix?.length || 0, Object.keys(nbaCount).length),
  ].filter(Boolean) as string[]
  // ფეხბურთი — თითო ლიგა ცალკე (მხოლოდ სადაც ბილეთია)
  for (const code of fbCodes) {
    const byUser = fbByLeague[code]
    if (!byUser) continue
    const tickets = Object.values(byUser).reduce((s, n) => s + n, 0)
    summaryLines.push(sportSummary(`⚽️ ${FB_LEAGUES[code].name}`, tickets, Object.keys(byUser).length)!)
  }
  const totalUsers = ids.length
  const summary = `━━━━━━━━━━━━━\n📊 <b>ჯამი სპორტების მიხედვით:</b>\n${summaryLines.join('\n')}\n\n🎫 <b>სულ: ${grandTotal} ბილეთი · ${totalUsers} მომხმარებელი</b>`

  return `🎫 <b>ბილეთები</b> — აქტიური ბილეთები\n\nსულ: <b>${grandTotal}</b> აქტიური ბილეთი (${totalUsers} მომხმარებელი)\n\n${lines.join('\n\n')}\n\n${summary}`
}

// ── ვერიფიცირებული მომხმარებლების რაოდენობა (phone ან telegram შევსებული — საიტის საკუთარი განმარტება) ──
async function cmdVerifiedUsers(chatId: number): Promise<string> {
  const { data: users } = await sb.from('users').select('id,phone,telegram')
  const total = users?.length || 0
  const verified = (users || []).filter((u: any) => u.phone || u.telegram).length
  const unverified = total - verified
  return `✅ <b>ვერიფიცირებული მომხმარებლები</b>\n\nვერიფიცირებული: <b>${verified}</b>\nარავერიფიცირებული: <b>${unverified}</b>\nსულ: <b>${total}</b>`
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('OK', { status: 200, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Telegram-Bot-Api-Secret-Token, X-Admin-Secret' } })
  }
  if (req.method !== 'POST') {
    return new Response('OK', { status: 200 })
  }
  try {
    const body = await req.json()
    if (body.notify) {
      const providedSecret = req.headers.get('X-Admin-Secret') || ''
      if (!ADMIN_NOTIFY_SECRET || providedSecret !== ADMIN_NOTIFY_SECRET) {
        return new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), { status: 401, headers: { ...corsHeaders, 'Access-Control-Allow-Origin': '*' } })
      }
      if (ADMIN_CHAT_ID) await sendMsg(ADMIN_CHAT_ID, body.notify)
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, 'Access-Control-Allow-Origin': '*' } })
    }
    const tgSecret = req.headers.get('X-Telegram-Bot-Api-Secret-Token') || ''
    if (!TG_WEBHOOK_SECRET || tgSecret !== TG_WEBHOOK_SECRET) {
      return new Response('OK', { status: 200 })
    }
    const msg = body.message
    if (!msg || !msg.text) return new Response('OK', { status: 200 })
    const chatId = msg.chat.id
    const text = msg.text.toLowerCase().trim()
    if (!ADMIN_CHAT_ID || String(chatId) !== String(ADMIN_CHAT_ID)) {
      await sendMsg(chatId, '⛔ არ გაქვს წვდომა')
      return new Response('OK', { status: 200 })
    }
    let response = ''
    // ── გენერალური ბრძანებები, სამივე სპორტის ჯვარედინი — არცერთ sport-პრეფიქსს არ ეკუთვნის ──
    // "ბილეთები" — მხოლოდ ზუსტი დამთხვევა, რომ "ufc ბილეთები"/"f1 ბილეთები"/"nba ბილეთები"
    // შესაბამის sport-ბრენჩში ჩავარდეს და არა აქ (ეს ბლოკი პირველია რიგში).
    if (text === 'ბილეთები' || text === 'ბილეთი' || text === 'tickets' || text === 'ticket' || text.includes('აქტივობ')) {
      response = await cmdTicketActivity(chatId)
    }
    else if (text.includes('ვერიფიც')) {
      response = await cmdVerifiedUsers(chatId)
    }
    // ── NBA ბრძანებები (F1-ის მსგავსად პრეფიქსით — UFC-ის ბრენჩში რომ არ ჩავარდეს) ──
    else if (text.startsWith('nba') || text.startsWith('/nba')) {
      const t = text.replace(/^\/?nba\s*/, '')
      if (t.includes('ბილეთ') || t.includes('ticket') || t.includes('აქტიურ')) {
        response = await cmdNbaActiveTickets(chatId)
      } else if (t.includes('სტატუს') || t.includes('status') || t === '') {
        response = await cmdNbaStatus(chatId)
      } else if (t.includes('კოეფ') || t.includes('odds')) {
        await sendMsg(chatId, '⏳ Odds API...')
        response = await cmdNbaOdds(chatId)
      } else if (t.includes('შედეგ') || t.includes('result')) {
        await sendMsg(chatId, '⏳ ESPN-დან NBA შედეგები...')
        response = await cmdNbaResults(chatId)
      } else if (t.includes('settle') || t.includes('დამუშავ')) {
        await sendMsg(chatId, '⏳ NBA Settlement...')
        response = await cmdNbaSettle(chatId)
      } else if (t.includes('რესეტ') || t.includes('reset')) {
        response = await cmdNbaReset(chatId, t.includes('force') || t.includes('ძალით'))
      } else {
        response = '🤷 ვერ გავიგე. NBA ბრძანებები: <b>help</b>'
      }
    }
    // ── F1 ბრძანებები (ჯერ ეს — "f1 კოეფ" UFC-ის ბრენჩში რომ არ ჩავარდეს) ──
    else if (text.startsWith('f1') || text.startsWith('/f1')) {
      const t = text.replace(/^\/?f1\s*/, '')
      if (t.includes('ბილეთ') || t.includes('ticket') || t.includes('აქტიურ')) {
        response = await cmdF1ActiveTickets(chatId)
      } else if (t.includes('სტატუს') || t.includes('status') || t === '') {
        response = await cmdF1Status(chatId)
      } else if (t.includes('კოეფ') || t.includes('odds')) {
        await sendMsg(chatId, '⏳ Cloudbet კოეფები...')
        response = await cmdF1Odds(chatId)
      } else if (t.includes('შედეგ') || t.includes('result')) {
        // ნომრით → ხელით; ნომრის გარეშე → ESPN-იდან ავტომატურად
        if (/\b(sprint_quali|sprint|race|quali|fastest_lap)\s+\d/.test(t)) {
          response = await cmdF1Result(chatId, t)
        } else {
          await sendMsg(chatId, '⏳ ESPN-დან F1 შედეგების წამოღება...')
          response = await cmdF1ResultAuto(chatId)
        }
      } else if (t.includes('მძღოლ') || t.includes('driver')) {
        response = await cmdF1Drivers(chatId)
      } else if (t.includes('settle') || t.includes('დამუშავ')) {
        await sendMsg(chatId, '⏳ F1 Settlement...')
        response = await cmdF1Settle(chatId)
      } else if (t.includes('რესეტ') || t.includes('reset')) {
        response = await cmdF1Reset(chatId, t.includes('force') || t.includes('ძალით'))
      } else if (t.includes('სრულად') || t.includes('full')) {
        response = await cmdF1Full(chatId)
      } else if (t.includes('ივენთ') || t.includes('რბოლ') || t.includes('race') || t.includes('event')) {
        await sendMsg(chatId, '⏳ ESPN-დან F1 რბოლის ძებნა...')
        response = await cmdF1CreateEvent(chatId)
      } else {
        response = '🤷 ვერ გავიგე. F1 ბრძანებები: <b>help</b>'
      }
    }
    // ── FOOTBALL გენერალური ("ფეხბურთი" / football — ყველა ლიგა ერთად) ──
    else if (text.startsWith('ფეხბურთ') || text.startsWith('football') || text.startsWith('/football')) {
      const t = text.replace(/^\/?(football|ფეხბურთ\S*)\s*/, '')
      if (t.includes('ბილეთ') || t.includes('ticket') || t.includes('აქტიურ')) {
        response = await cmdFbAllTickets()
      } else if (t.includes('სტატუს') || t.includes('status') || t === '') {
        response = await cmdFbAllStatus()
      } else {
        response = 'ℹ️ ფეხბურთის კოეფები/გუნდები/შედეგები კონკრეტულ ლიგაზეა.\nმაგ: <b>laliga კოეფები</b>, <b>ucl გუნდები</b>, <b>epl შედეგები</b>.\nლიგები: laliga · epl · seriea · bundesliga · ligue1 · ucl'
      }
    }
    // ── FOOTBALL ბრძანებები (ლიგის პრეფიქსით: laliga/epl/seriea/bundesliga/ligue1/ucl) ──
    else if (matchFootballLeague(text)) {
      const L = matchFootballLeague(text)!
      const t = L.rest
      if (t.includes('ბილეთ') || t.includes('ticket') || t.includes('აქტიურ')) {
        response = await cmdFbTickets(L)
      } else if (t.includes('კოეფ') || t.includes('odds')) {
        response = await cmdFbOdds(L)
      } else if (t.includes('გუნდ') || t.includes('team') || t.includes('მატჩ') || t.includes('fixture') || t.includes('ფიქსტ')) {
        response = await cmdFbFixtures(L)
      } else if (t.includes('ივენთ') || t.includes('event')) {
        await sendMsg(chatId, '⏳ ESPN-დან ფიქსტურები...')
        response = await cmdFbEvent(L)
      } else if (t.includes('შედეგ') || t.includes('result')) {
        response = await cmdFbResults(L)
      } else if (t.includes('settle') || t.includes('დამუშავ')) {
        await sendMsg(chatId, '⏳ Football settlement...')
        response = await cmdFbSettle(L)
      } else if (t.includes('რესეტ') || t.includes('reset')) {
        response = await cmdFbReset(L, t.includes('force') || t.includes('ძალით'))
      } else {
        response = await cmdFbStatus(L)
      }
    }
    else if (text === '/start' || text === 'help' || text === '/help') {
      response = `🥊 <b>Fight Night Fantasy Bot</b>\n\n<b>── გენერალური ბრძანებები ──</b>\n🎫 <b>ბილეთები</b> — აქტიური ბილეთები (სამივე სპორტი ჯვარედინად + ჯამი სპორტების მიხედვით)\n✅ <b>ვერიფიცირებული იუზერები</b> — რამდენ მომხმარებელს აქვს ნომერი/ტელეგრამი\n\n<b>── UFC ──</b>\n📥 <b>ufc ივენთი</b> — ESPN-დან მომდევნო ივენთი\n🔃 <b>ufc ბრძოლები</b> — არსებულ ივენთს ESPN-ს ადარებს, დაკლებულ ბრძოლებს ამატებს\n🖼️ <b>ufc ფოტო</b> — მებრძოლების ფოტოები\n📊 <b>ufc კოეფიციენტები</b> — Odds API განახლება\n🏆 <b>ufc შედეგები</b> — ESPN-დან შედეგები\n🏁 <b>ufc settle</b> — ბილეთების დამუშავება\n🔄 <b>ufc სრულად</b> — ყველაფერი ერთად\n🎫 <b>ufc ბილეთები</b> — აქტიური ბილეთები (ვინ რას დებს)\n📋 <b>ufc სტატუსი</b> — მდგომარეობა\n💰 <b>ufc რესეტი</b> — ბალანსები → 1,000\n\n<b>── F1 ──</b>\n📥 <b>f1 ივენთი</b> — ESPN-დან მომდევნო რბოლა\n🎫 <b>f1 ბილეთები</b> — აქტიური F1 ბილეთები\n📋 <b>f1 სტატუსი</b> — რბოლა/მარკეტები/ბილეთები\n📊 <b>f1 კოეფ</b> — Cloudbet კოეფების განახლება\n🏆 <b>f1 შედეგი</b> — ESPN-დან ავტომატურად (ან ხელით: <b>f1 შედეგი race 1</b> / <b>f1 შედეგი fastest_lap 1</b>)\n🏎️ <b>f1 მძღოლები</b> — ნომრების სია\n🏁 <b>f1 settle</b> — ბილეთები + რბოლის დახურვა + რესეტი\n💰 <b>f1 რესეტი</b> — F1 ბალანსები → 1,000\n🔄 <b>f1 სრულად</b> — კოეფ+settle+სტატუსი\n\n<b>── NBA ──</b>\n📋 <b>nba სტატუსი</b> — თამაშები/ბილეთები\n📊 <b>nba კოეფ</b> — Odds API განახლება\n🏆 <b>nba შედეგები</b> — ESPN შედეგები + settle\n🏁 <b>nba settle</b> — ბილეთების დამუშავება\n🎫 <b>nba ბილეთები</b> — აქტიური ბილეთები\n💰 <b>nba რესეტი</b> — NBA ბალანსები → 1,000 (ავტო: ყოველ ორშაბათს)\n\n<b>── ⚽️ ფეხბურთი ──</b>\n<i>ლიგები: laliga · epl · seriea · bundesliga · ligue1 · ucl</i>\n📋 <b>laliga</b> — სტატუსი (ტური/მატჩები/ბილეთები)\n📊 <b>laliga კოეფები</b> — მიმდინარე ტურის კოეფები (1X2 + ტოტალი)\n⚽️ <b>laliga გუნდები</b> — ტურის მატჩები\n📥 <b>laliga ივენთი</b> — ESPN ფიქსტურები (რისი წამოღებაც შეიძლება)\n🏆 <b>laliga შედეგები</b> — დასრულებული მატჩები\n🏁 <b>laliga settle</b> — ტურის settlement\n🎫 <b>laliga ბილეთები</b> — აქტიური ბილეთები\n💰 <b>laliga რესეტი</b> — ბალანსები → 1,000\n<i>იგივე ბრძანებები ყველა ლიგაზე (მაგ. ucl კოეფები, epl გუნდები).</i>`
    }
    else if (text.startsWith('ufc') || text.startsWith('/ufc')) {
      const t = text.replace(/^\/?ufc\s*/, '')
      if (t.includes('სინქ') || t.includes('ბრძოლ') || t === 'განახლება') {
        await sendMsg(chatId, '⏳ ESPN-ს ვადარებ არსებულ ივენთს...')
        response = await cmdSyncFights(chatId)
      } else if (t.includes('ივენთ') || t.includes('event')) {
        await sendMsg(chatId, '⏳ ESPN-დან ძებნა...')
        response = await cmdUpdateEvent(chatId)
      } else if (t.includes('ფოტო') || t.includes('photo')) {
        await sendMsg(chatId, '⏳ ფოტოების განახლება...')
        response = await cmdUpdatePhotos(chatId)
      } else if (t.includes('კოეფ') || t.includes('odds')) {
        await sendMsg(chatId, '⏳ Odds API...')
        response = await cmdUpdateOdds(chatId)
      } else if (t.includes('შედეგ') || t.includes('result')) {
        await sendMsg(chatId, '⏳ ESPN შედეგები...')
        response = await cmdFetchResults(chatId)
      } else if (t.includes('settle') || t.includes('დამუშავება')) {
        await sendMsg(chatId, '⏳ Settlement...')
        response = await cmdSettle(chatId)
      } else if (t.includes('სრულად') || t.includes('full')) {
        response = await cmdFull(chatId)
      } else if (t.includes('ბილეთ') || t.includes('ticket') || t.includes('აქტიურ')) {
        response = await cmdActiveTickets(chatId)
      } else if (t.includes('სტატუს') || t.includes('status') || t === '') {
        response = await cmdStatus(chatId)
      } else if (t.includes('რესეტ') || t.includes('reset')) {
        await sendMsg(chatId, '⏳ ბალანსების რესეტი...')
        response = await cmdResetBalances(chatId, t.includes('force') || t.includes('ძალით'))
      } else {
        response = '🤷 ვერ გავიგე. UFC ბრძანებები: <b>help</b>'
      }
    }
    else if (text === 'იუთუბი' || text === '/იუთუბი') {
      response = await cmdYoutubeSync()
    }
    else {
      response = '🤷 ვერ გავიგე. დაწერე <b>help</b> კომანდების სანახავად.'
    }
    await sendMsg(chatId, response)
    return new Response('OK', { status: 200 })
  } catch (e) {
    console.error('Bot error:', e)
    return new Response('OK', { status: 200 })
  }
})
