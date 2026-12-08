globalThis.WebSocket = require('ws');
// ============================================================
//  UFC Fantasy — Zero-Touch Automation Script
//  GitHub Actions-ით ყოველ 30 წუთში ეშვება
//
//  რას აკეთებს:
//  1. upcoming ივენთი არ არსებობს + ორშაბათია? → ESPN-დან მომდევნოს ქმნის
//  2. ივენთი დასრულდა? → ESPN შედეგები + settlement
//  3. ივენთამდე დრო არის? → კოეფიციენტების განახლება (11:00 და 23:00 თბილისის დრო)
//  4. Settlement-ის შემდეგ → ბალანსების რესტარტი
// ============================================================

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const ODDS_API_KEY      = process.env.ODDS_API_KEY || '';
const BACKUP_SHEET_URL  = process.env.BACKUP_SHEET_URL || '';
const TG_TOKEN          = process.env.TELEGRAM_BOT_TOKEN || '';
const TG_CHAT           = process.env.TELEGRAM_CHAT_ID || '';
const ESPN_BASE         = 'https://site.web.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard';
const SKIP_EVENT_RE     = /contender series|dwcs/i;   // Dana White's Contender Series — არ ვქმნით (developmental show)

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ SUPABASE_URL და SUPABASE_KEY აუცილებელია');
  process.exit(1);
}

const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// ── HELPERS ──────────────────────────────────────────────────

function log(msg) { console.log(`[${new Date().toISOString()}] ${msg}`); }

function countryToFlag(alt) {
  const map = {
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
    'Kenya':'🇰🇪','DR Congo':'🇨🇩','Democratic Republic of Congo':'🇨🇩', 'Congo':'🇨🇬','Republic of the Congo':'🇨🇬','Senegal':'🇸🇳','Angola':'🇦🇴',
  };
  return map[alt] || '🏳️';
}

function nameSimilarity(a, b) {
  const norm = s => s.toLowerCase().replace(/[^a-z]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const wa = norm(a), wb = norm(b);
  let matches = 0;
  for (const w of wa) {
    if (wb.some(x => x.startsWith(w.slice(0, 4)) || w.startsWith(x.slice(0, 4)))) matches++;
  }
  return matches / Math.max(wa.length, wb.length, 1);
}

function parseESPNMethod(comp) {
  const sources = [
    comp.headlines?.[0]?.description || '',
    comp.notes?.[0]?.headline || '',
    comp.status?.type?.description || ''
  ];
  for (const src of sources) {
    if (!src) continue;
    const s = src.toLowerCase();
    if (s.includes('ko') || s.includes('tko')) return 'KO/TKO';
    if (s.includes('sub')) return 'Submission';
    if (s.includes('dec') || s.includes('decision') || s.includes('unanimous') || s.includes('split')) return 'Decision';
    if (s.includes('no contest')) return 'No Contest';
    if (s.includes('dq') || s.includes('disqualif')) return 'DQ';
  }
  return '';
}

// "კვლავ card-ზეა" დამთხვევა: AND-ლოგიკა (ორივე მხარე უნდა ემთხვეოდეს) — ერთი ID-ს OR-მატჩი
// false-positive-ს იძლევა, თუ headliner ბარელში დარჩა, მაგრამ ოპონენტი შეიცვალა
// (UFC Fight Night: Adesanya vs Magomedov → Adesanya vs Kopylov, production incident 2026-12-05:
// Adesanya-ს espn_id ორივე bout-ში ფიგურირებდა, ძველი fight 467 არასდროს ვოიდდებოდა).
// name-pair fallback — თუ ESPN-მა ერთ-ერთი მხარის espn_id შეცვალა (არასტაბილურია).
function sameBout(idsA, namesA, idsB, namesB) {
  const a = (idsA || []).filter(Boolean).map(String);
  const b = (idsB || []).filter(Boolean).map(String);
  const bothIdsMatch = a.length === 2 && b.length === 2 && a.every(id => b.includes(id));
  const na = (namesA || []).filter(Boolean);
  const nb = (namesB || []).filter(Boolean);
  const bothNamesMatch = na.length === 2 && nb.length === 2 &&
    [...na].sort().join('|') === [...nb].sort().join('|');
  return bothIdsMatch || bothNamesMatch;
}

// (settlement-ის ლოგიკა — selectionWon/methodMatches — გადატანილია settle_event_tickets
//  SQL RPC-ში (#5): ატომურია და #4-ის null-fallback-იც იქაა გასწორებული.)

async function fetchJSON(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(15000) });   // 15წმ timeout + UA (ESPN 403-ის თავიდან აცილება)
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${url}`);
  return res.json();
}

async function sendTelegram(msg) {
  if (!TG_TOKEN || !TG_CHAT) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT, text: msg, parse_mode: 'HTML' })
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      let desc = body;
      try { desc = JSON.parse(body).description || body; } catch {}
      log(`⚠ Telegram შეცდომა: HTTP ${res.status} — ${desc}`);
    }
  } catch (e) { log('⚠ Telegram შეცდომა: ' + e.message); }
}

async function fetchAthleteDetails(espnId) {
  try {
    const a = await fetchJSON(`https://sports.core.api.espn.com/v2/sports/mma/athletes/${espnId}`);
    return {
      age: a.age || null,
      height_cm: a.height ? Math.round(a.height * 2.54) : null,
      weight_kg: a.weight ? Math.round(a.weight * 0.4536) : null,
      reach_cm: a.reach ? Math.round(a.reach * 2.54) : null,
    };
  } catch { return { age: null, height_cm: null, weight_kg: null, reach_cm: null }; }
}

// ── STEP 1: ახალი ივენთის შექმნა ────────────────────────────

async function findNextESPNEvent() {
  // ბაზაში უკვე არსებული ივენთების სახელები — რომ დასრულებული/მიმდინარე ივენთი
  // ხელახლა არ წამოვიღოთ (ESPN-ზე დასრულებული ივენთი კიდევ დიდხანს ჩანს).
  const { data: existing } = await sb.from('events').select('name');
  const existingNames = new Set((existing || []).map(e => (e.name || '').trim().toLowerCase()));

  const today = new Date();
  for (let i = 0; i <= 30; i++) {
    const d = new Date(today); d.setDate(d.getDate() + i);
    const dateStr = d.toISOString().slice(0, 10).replace(/-/g, '');
    try {
      const data = await fetchJSON(`${ESPN_BASE}?dates=${dateStr}`);
      if (data.events && data.events.length > 0) {
        // გავფილტროთ ის ივენთები, რომლებიც უკვე ბაზაშია
        const fresh = data.events.filter(ev => !existingNames.has((ev.name || '').trim().toLowerCase()) && !SKIP_EVENT_RE.test(ev.name || ''));
        if (fresh.length > 0) {
          // დავაბრუნოთ ობიექტი მხოლ ახალი ივენთებით (createEventFromESPN events[0]-ს იღებს)
          return { ...data, events: fresh };
        }
        // თუ ამ დღის ყველა ივენთი უკვე ბაზაშია — ვაგრძელებთ ძებნას მომდევნო დღეებში
      }
    } catch {}
  }
  return null;
}

async function upsertFighter(f) {
  const slug = f.name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-');
  const imageUrl = f.espn_id ? `https://a.espncdn.com/i/headshots/mma/players/full/${f.espn_id}.png` : null;

  // ჯერ espn_id-ით (სახელი შეიძლება შეიცვალოს), მერე სახელით. limit(1) — დუბლ სახელზე maybeSingle error-ს აბრუნებს
  let existing = null;
  if (f.espn_id) ({ data: existing } = await sb.from('fighters').select('id,espn_id').eq('espn_id', f.espn_id).limit(1).maybeSingle());
  if (!existing) ({ data: existing } = await sb.from('fighters').select('id,espn_id').eq('name', f.name).limit(1).maybeSingle());
  if (existing) {
    // სახელი ემთხვევა, espn_id — არა: ESPN-ზე იგივე სახელის სხვა მებრძოლია (Anthony Romero 4684470 ≠ 5454993).
    // espn_id-ს/სტატებს არ ვცვლით — გადაწერა knownPairs-ს არღვევდა და ბრძოლა 4-ჯერ დაემატა (UFC 332).
    if (f.espn_id && existing.espn_id && String(existing.espn_id) !== String(f.espn_id)) {
      log(`  ⚠ espn_id კონფლიქტი: ${f.name} — ბაზაში ${existing.espn_id}, ESPN-ზე ${f.espn_id} (ჩანაწერი უცვლელია)`);
      await sendTelegram(`⚠️ <b>espn_id კონფლიქტი</b>\n\n${f.name}\nბაზაში: ${existing.espn_id}\nESPN: ${f.espn_id}\n\nშესაძლოა სხვა მებრძოლია იგივე სახელით — ჩანაწერი არ შევცვალე, შეამოწმე ხელით.`);
      return existing.id;
    }
    const upd = {};
    if (f.age)       upd.age       = f.age;
    if (f.height_cm) upd.height_cm = f.height_cm;
    if (f.weight_kg) upd.weight_kg = f.weight_kg;
    if (f.reach_cm)  upd.reach_cm  = f.reach_cm;
    if (f.record)    upd.record    = f.record;
    if (f.espn_id)   upd.espn_id   = f.espn_id;
    if (imageUrl)    upd.image_url = imageUrl;
    if (Object.keys(upd).length) await sb.from('fighters').update(upd).eq('id', existing.id);
    return existing.id;
  }

  const { data, error } = await sb.from('fighters').insert({
    name: f.name, flag: f.flag, country: f.country,
    record: f.record || null, ufc_slug: slug,
    espn_id: f.espn_id || null, image_url: imageUrl,
    age: f.age || null, height_cm: f.height_cm || null,
    weight_kg: f.weight_kg || null, reach_cm: f.reach_cm || null,
  }).select().maybeSingle();

  if (error) { log(`  ⚠ მებრძოლი ვერ შეიქმნა: ${f.name} — ${error.message}`); return null; }
  return data?.id || null;
}

async function createEventFromESPN(espnData) {
  const event = espnData.events[0];
  const venue = event.competitions[0]?.venue;
  const city    = venue?.address?.city || '';
  const country = venue?.address?.country || '';
  const location = city && country ? `${city}, ${country}` : city || country;

  // #8: დუბლის შემოწმება case-insensitive-ად (ilike wildcards-ის გარეშე = უბრალო
  // რეგისტრმიუხედავო ტოლობა) — findNextESPNEvent-ის ლოგიკას ემთხვევა.
  const { data: existingRows, error: existingErr } = await sb.from('events')
    .select('id').ilike('name', event.name).order('id', { ascending: true });
  if (existingErr) { log(`⚠ ივენთის შემოწმება ვერ მოხერხდა: ${existingErr.message}`); return null; }
  if (existingRows && existingRows.length > 0) {
    log(`ივენთი უკვე არსებობს: ${event.name} (${existingRows.length} ჩანაწერი ბაზაში) — ახალი აღარ იქმნება`);
    return existingRows[0].id;
  }

  // ივენთი ჯერ იქმნება — ბალანსების რესეტი მხოლოდ წარმატებული insert-ის შემდეგ (#9)
  const { data: evData, error: evErr } = await sb.from('events').insert({
    name: event.name, location, event_date: event.date, status: 'upcoming'
  }).select().maybeSingle();

  if (evErr) {
    // #8: unique index-მა (events_name_lower_unique) დაიჭირა პარალელური insert —
    // ესე იგი სხვა გაშვებამ უკვე შექმნა. არსებულს ვაბრუნებთ, reset აღარ ხდება.
    if (evErr.code === '23505') {
      const { data: dup } = await sb.from('events').select('id').ilike('name', event.name).order('id', { ascending: true }).limit(1);
      log(`ივენთი პარალელურად შეიქმნა (unique index) — არსებულს ვიყენებთ`);
      return dup && dup[0] ? dup[0].id : null;
    }
    log(`❌ ივენთის შეცდომა: ${evErr.message}`);
    return null;
  }
  log(`✅ ივენთი შეიქმნა: ${event.name} (id: ${evData.id})`);

  // #9: ბალანსების რესტარტი — ივენთის წარმატებით შექმნის შემდეგ
  log('💰 ბალანსების რესტარტი → 1,000');
  await sb.from('users').update({ balance: 1000 }).gte('id', '00000000-0000-0000-0000-000000000000');

  // ბრძოლები
  const comps = [...event.competitions].reverse();
  let saved = 0;

  for (let idx = 0; idx < comps.length; idx++) {
    const c = comps[idx];
    const redC  = c.competitors.find(x => x.order === 1) || c.competitors[0];
    const blueC = c.competitors.find(x => x.order === 2) || c.competitors[1];
    const rounds = c.format?.regulation?.periods || 3;

    const redDetails  = redC?.id  ? await fetchAthleteDetails(redC.id) : {};
    const blueDetails = blueC?.id ? await fetchAthleteDetails(blueC.id) : {};

    const red = {
      name: redC?.athlete?.fullName || '', flag: countryToFlag(redC?.athlete?.flag?.alt || ''),
      country: redC?.athlete?.flag?.alt || '', record: redC?.records?.[0]?.summary || '',
      espn_id: redC?.id || '', ...redDetails
    };
    const blue = {
      name: blueC?.athlete?.fullName || '', flag: countryToFlag(blueC?.athlete?.flag?.alt || ''),
      country: blueC?.athlete?.flag?.alt || '', record: blueC?.records?.[0]?.summary || '',
      espn_id: blueC?.id || '', ...blueDetails
    };

    const redId  = await upsertFighter(red);
    const blueId = await upsertFighter(blue);
    if (!redId || !blueId) continue;

    const { error: fErr } = await sb.from('fights').insert({
      event_id: evData.id, red_fighter_id: redId, blue_fighter_id: blueId,
      weight_class: c.type?.abbreviation || 'Unknown',
      max_rounds: rounds, bout_order: idx + 1,
      is_title_bout: rounds === 5, red_odds: null, blue_odds: null,
      show_details: false, status: 'upcoming', starts_at: c.date || null,
    });

    if (!fErr) { log(`  🥊 ${red.name} vs ${blue.name}`); saved++; }
  }

  log(`✅ ${saved} ბრძოლა შეიქმნა`);
  await sendTelegram(`🆕 <b>ახალი ივენთი შეიქმნა</b>\n\n${event.name}\n📍 ${location}\n🥊 ${saved} ბრძოლა\n💰 ბალანსები → 1,000`);
  return evData.id;
}

// ── STEP 1b: ახალი ბრძოლების სინქრონი (ESPN-ზე დამატებული bout-ები) ──
// არსებულ upcoming ივენთს ვამატებთ მხოლოდ ახალ ბრძოლებს. არსებულ ბრძოლებს/მებრძოლებს
// არ ვცვლით, ბალანსს არ ვარესეტებთ, ახალ ივენთს არ ვქმნით (დუბლის გარეშე).
async function syncNewFights(eventId, eventName, eventDate) {
  let espnData;
  try {
    const dateStr = new Date(eventDate).toISOString().slice(0, 10).replace(/-/g, '');
    espnData = await fetchJSON(`${ESPN_BASE}?dates=${dateStr}`);
  } catch (e) { log(`⚠ syncNewFights ESPN შეცდომა: ${e.message}`); return 0; }
  if (!espnData.events || !espnData.events.length) return 0;

  // თარიღი — ძირითადი სიგნალი (ამ თარიღზე ESPN-ზე ჩვეულებრივ ერთი UFC card არის);
  // სახელი — მეორადი/დადასტურების სიგნალი. UFC headliner-ის შეცვლისას ESPN მთელ card-ს
  // გადაარქმევს (მაგ: "...Adesanya vs Magomedov" → "...Adesanya vs Kopylov") — ეს აღარ
  // უნდა იყოს hard-abort, თორემ syncNewFights დუმდება ყოველ გაშვებაზე (production incident 2026-12-05).
  let event;
  if (espnData.events.length === 1) {
    event = espnData.events[0];
  } else {
    // ერთზე მეტი card ამ თარიღზე — სახელი გვჭირდება იმის დასადგენად, რომელია ჩვენი
    event = espnData.events.find(e => e.name === eventName);
    if (!event) {
      log(`⚠ ${espnData.events.length} card არის ESPN-ზე ამ თარიღზე, ვერცერთი ემთხვევა "${eventName}"-ს — ხელით შემოწმება საჭიროა`);
      await sendTelegram(`⚠️ <b>ESPN card ვერ მოიძებნა</b>\n\n"${eventName}" — ამ თარიღზე ESPN-ზე ${espnData.events.length} card ჩანს, ვერცერთი ემთხვევა ამ სახელს.\n\n➡️ ხელით შეამოწმე, name auto-update არ მოხდება.`);
      return 0;
    }
  }
  if (event.name !== eventName) {
    // ყოველ 30 წუთში იგივე alert-ის განმეორება (~48/დღეში) თავიდან ავიცილოთ — app_state-ში
    // ვინახავთ ბოლოს ცნობილი ESPN-სახელს ამ event-ისთვის; იგივე სახელზე აღარ ვაგზავნით,
    // ახალ სახელზე (ან პირველად) — კი. (ცხრილის ახალი სვეტი არ სჭირდება — unmatched_fights-ის იგივე convention.)
    const renameStateKey = `card_renamed_${eventId}`;
    const { data: renameStateRow } = await sb.from('app_state').select('value').eq('key', renameStateKey).maybeSingle();
    if (renameStateRow?.value !== event.name) {
      log(`⚠ ESPN-მა card-ის სახელი გადაარქვა: "${eventName}" → "${event.name}"`);
      await sendTelegram(`⚠️ <b>ESPN-მა card-ს სახელი გადაარქვა</b>\n\n${eventName}\n↓\n${event.name}\n\n➡️ ეს ჩანაცვლებული headliner-ის ნიშანი შეიძლება იყოს — ხელით გადაამოწმე. events.name ავტომატურად არ შეცვლილა.`);
      const { error: renameStateErr } = await sb.from('app_state').upsert({ key: renameStateKey, value: event.name, updated_at: new Date().toISOString() });
      if (renameStateErr) log(`  ⚠ card_renamed app_state ვერ განახლდა — ${renameStateErr.message}`);
    } else {
      log(`⚠ ESPN card-ის სახელი კვლავ "${event.name}"-ია (უკვე ეცნობა ადრე) — ტელეგრამი აღარ მეორდება`);
    }
  }

  // არსებული ბრძოლების espn_id-ები + მაქს. bout_order
  const { data: dbFights } = await sb.from('fights')
    .select('id,status,is_voided,bout_order,red:fighters!red_fighter_id(name,espn_id),blue:fighters!blue_fighter_id(name,espn_id)')
    .eq('event_id', eventId);
  const _nn2 = (x) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  const _pk = (a, b) => [String(a || ''), String(b || '')].sort().join('|');
  const _nk = (a, b) => [_nn2(a), _nn2(b)].sort().join('|');
  // წყვილი „ცნობილია", თუ ემთხვევა espn_id-ით ან სახელით — espn_id არასტაბილურია (ESPN-ზე ერთ bout-ს
  // სხვადასხვა id ჩნდებოდა → ბრძოლა 4-ჯერ დაემატა). void-ებიც ითვლება: ხელით ნეიტრალებული წყვილი
  // ხელახლა არ უნდა დაემატოს (ჩანაცვლება = ახალი წყვილი → მაინც დაემატება).
  const knownPairs = new Set();
  const knownNames = new Set();
  let maxOrder = 0;
  for (const f of (dbFights || [])) {
    knownPairs.add(_pk(f.red?.espn_id, f.blue?.espn_id));
    if (f.red?.name && f.blue?.name) knownNames.add(_nk(f.red.name, f.blue.name));
    if ((f.bout_order || 0) > maxOrder) maxOrder = f.bout_order;
  }

  const comps = [...event.competitions].reverse();
  let added = 0;
  const addedNames = [];
  for (const c of comps) {
    const redC  = c.competitors.find(x => x.order === 1) || c.competitors[0];
    const blueC = c.competitors.find(x => x.order === 2) || c.competitors[1];
    if (!redC || !blueC) continue;
    // ეს წყვილი უკვე გვაქვს (id-ით ან სახელით) → ვტოვებთ. ჩანაცვლება = ახალი წყვილი → დაემატება.
    if (knownPairs.has(_pk(redC.id, blueC.id))) continue;
    if (knownNames.has(_nk(redC.athlete?.fullName, blueC.athlete?.fullName))) continue;
    const rounds = c.format?.regulation?.periods || 3;
    const redDetails  = redC?.id  ? await fetchAthleteDetails(redC.id)  : {};
    const blueDetails = blueC?.id ? await fetchAthleteDetails(blueC.id) : {};
    const red = {
      name: redC?.athlete?.fullName || '', flag: countryToFlag(redC?.athlete?.flag?.alt || ''),
      country: redC?.athlete?.flag?.alt || '', record: redC?.records?.[0]?.summary || '',
      espn_id: redC?.id || '', ...redDetails
    };
    const blue = {
      name: blueC?.athlete?.fullName || '', flag: countryToFlag(blueC?.athlete?.flag?.alt || ''),
      country: blueC?.athlete?.flag?.alt || '', record: blueC?.records?.[0]?.summary || '',
      espn_id: blueC?.id || '', ...blueDetails
    };
    const redId  = await upsertFighter(red);
    const blueId = await upsertFighter(blue);
    if (!redId || !blueId) continue;

    maxOrder++;
    const { error: fErr } = await sb.from('fights').insert({
      event_id: eventId, red_fighter_id: redId, blue_fighter_id: blueId,
      weight_class: c.type?.abbreviation || 'Unknown', max_rounds: rounds,
      bout_order: maxOrder, is_title_bout: rounds === 5,
      red_odds: null, blue_odds: null, show_details: false, status: 'upcoming',
      starts_at: c.date || null,
    });
    if (!fErr) {
      added++; addedNames.push(`${red.name} vs ${blue.name}`);
      knownPairs.add(_pk(redC.id, blueC.id));
      knownNames.add(_nk(red.name, blue.name));
      log(`  ➕ ახალი ბრძოლა დაემატა: ${red.name} vs ${blue.name} (espn ${redC.id} / ${blueC.id})`);
    } else {
      log(`  ⚠ ბრძოლა ვერ დაემატა: ${red.name} vs ${blue.name} — ${fErr.message}`);
    }
  }

  // ── bout_order-ის სრული გასწორება ESPN-ის რიგით (append-ის ნაცვლად რეალური პოზიცია) ──
  // comps = [main ... პირველი prelim] → პოზიცია idx+1 (main=1). სახელით ვამთხვევთ (espn_id შეიძლება ძველი იყოს).
  const posMap = new Map();
  const dateMap = new Map();   // წყვილი → ESPN-ის segment-ის start დრო (c.date) — starts_at-ის რეფრეშისთვის
  comps.forEach((c, idx) => {
    const nm = (c.competitors || []).map(x => _nn2(x.athlete?.fullName)).filter(Boolean).sort();
    if (nm.length === 2) {
      posMap.set(nm.join('|'), idx + 1);
      if (c.date) dateMap.set(nm.join('|'), c.date);
    }
  });
  const { data: allF } = await sb.from('fights')
    .select('id,bout_order,starts_at,red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name)')
    .eq('event_id', eventId);
  let maxPos = comps.length, reordered = 0, startsAtUpdated = 0;
  for (const f of (allF || [])) {
    const key = [_nn2(f.red?.name), _nn2(f.blue?.name)].sort().join('|');
    let pos = posMap.get(key);
    if (pos == null) { maxPos++; pos = maxPos; }        // ESPN-ზე აღარ არის (phantom/void) → ბოლოში

    const patch = {};
    if (f.bout_order !== pos) patch.bout_order = pos;
    // UFC ხშირად ცვლის segment-ების დროს — ყოველ სინქრონზე ვადარებთ რეალურ დროს (არასდროს ვასუფთავებთ null-ით)
    const newDate = dateMap.get(key);
    if (newDate && (!f.starts_at || new Date(f.starts_at).getTime() !== new Date(newDate).getTime())) {
      patch.starts_at = newDate;
    }
    if (Object.keys(patch).length > 0) {
      await sb.from('fights').update(patch).eq('id', f.id);
      if (patch.bout_order !== undefined) reordered++;
      if (patch.starts_at !== undefined) startsAtUpdated++;
    }
  }
  if (reordered > 0) log(`  🔢 bout_order გასწორდა ${reordered} ბრძოლაზე (ESPN რიგით)`);
  if (startsAtUpdated > 0) log(`  🕐 starts_at განახლდა ${startsAtUpdated} ბრძოლაზე (ESPN-ის segment დროით)`);

  if (added > 0) {
    await sendTelegram(`➕ <b>ახალი ბრძოლა(ები) დაემატა</b>\n\n${eventName}\n${addedNames.map(n => '🥊 ' + n).join('\n')}\n\n➡️ კოეფიციენტები მომდევნო განახლებაზე ჩაიწერება.`);
  }

  // ── ივენთამდე ვოიდი: ESPN card-იდან მოხსნილი ან ჩანაცვლებული ბრძოლები ──
  // უსაფრთხოება: ვასრულებთ მხოლოდ თუ ESPN-მა რეალური card დააბრუნა (თორემ ცარიელი/
  // ნაწილობრივი პასუხი ყველაფერს დაავოიდებდა). ბრძოლას არ ვშლით — ვნეიტრალებთ (refund).
  let voided = 0;
  if (event.competitions && event.competitions.length > 0) {
    const cardIds = new Set();
    const cardNames = new Set();
    const _nn = (x) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const c of event.competitions) {
      for (const x of (c.competitors || [])) { if (x.id) cardIds.add(String(x.id)); const nm = x.athlete?.fullName; if (nm) cardNames.add(_nn(nm)); }
    }
    for (const f of (dbFights || [])) {
      if (f.status !== 'upcoming' || f.is_voided) continue;        // მხოლოდ ღია ბრძოლა
      const rid = String(f.red?.espn_id || '');
      const bid = String(f.blue?.espn_id || '');
      if (!rid && !bid) continue;                                   // espn_id აკლია — ვერ ვამოწმებთ
      const redOn  = (rid && cardIds.has(rid)) || (f.red?.name && cardNames.has(_nn(f.red.name)));
      const blueOn = (bid && cardIds.has(bid)) || (f.blue?.name && cardNames.has(_nn(f.blue.name)));
      let reason = '';
      if (!redOn && !blueOn)      reason = 'ორივე მებრძოლი ESPN card-იდან მოხსნილია (ბრძოლა გაუქმდა)';
      else if (redOn !== blueOn)  reason = 'ერთი მებრძოლი შეიცვალა ESPN-ზე (ჩანაცვლება)';
      if (!reason) continue;                                        // ორივე card-ზეა → ბრძოლა ხელუხლებელი

      await sb.from('fights').update({ status: 'completed', is_voided: true }).eq('id', f.id);
      log(`  ⚖️ ივენთამდე ვოიდი: ${f.red?.name} vs ${f.blue?.name} — ${reason}`);
      await sendTelegram(`⚖️ <b>ბრძოლა ნეიტრალდა — წინასწარ (void)</b>\n\n${f.red?.name} vs ${f.blue?.name}\nმიზეზი: ${reason}\n\n➡️ სინგლ ბილეთებზე stake მაშინვე დაბრუნდება; parlay-ში ეს ბრძოლა ამოვარდება.`);
      voided++;
    }
    // დაუყოვნებელი refund — settle_event_tickets idempotent-ია, მხოლოდ სრულად გადაწყვეტილ ბილეთს ხურავს
    if (voided > 0) {
      const { data: sres, error: serr } = await sb.rpc('settle_event_tickets', { p_event_id: eventId });
      if (serr || !sres?.ok) log(`⚠ ივენთამდე refund RPC: ${sres?.error || serr?.message || 'შეცდომა'}`);
      else log(`↩️ ივენთამდე refund: ${sres.voided || 0} ბილეთი დაბრუნდა`);
    }
  }

  return added + voided;
}

// ── STEP 2: კოეფიციენტების განახლება ─────────────────────────

async function updateOdds(eventId) {
  if (!ODDS_API_KEY) { log('⏭ Odds API key არ არის — გამოტოვება'); return 0; }

  const { data: fights } = await sb.from('fights')
    .select('id,red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name)')
    .eq('event_id', eventId).eq('status', 'upcoming');

  if (!fights || fights.length === 0) return 0;

  try {
    const url = `https://api.the-odds-api.com/v4/sports/mma_mixed_martial_arts/odds/?apiKey=${ODDS_API_KEY}&regions=eu&markets=h2h&oddsFormat=decimal`;
    const oddsData = await fetchJSON(url);
    let updated = 0;

    for (const fight of fights) {
      const redName  = fight.red?.name || '';
      const blueName = fight.blue?.name || '';

      let bestGame = null, bestScore = 0;
      for (const game of oddsData) {
        const score = Math.max(
          nameSimilarity(game.home_team, redName) + nameSimilarity(game.away_team, blueName),
          nameSimilarity(game.home_team, blueName) + nameSimilarity(game.away_team, redName)
        );
        if (score > bestScore) { bestScore = score; bestGame = game; }
      }
      if (bestScore < 1.0 || !bestGame) continue;   // #14: 0.5→1.0, ორივე მხარე უნდა დაემთხვეს

      const preferred = ['pinnacle','betonlineag','betsson','nordicbet','coolbet'];
      let bm = null;
      for (const key of preferred) { bm = bestGame.bookmakers.find(b => b.key === key); if (bm) break; }
      if (!bm) bm = bestGame.bookmakers?.[0];
      const h2h = bm?.markets?.find(m => m.key === 'h2h');
      if (!h2h) continue;

      const redOdds  = h2h.outcomes.find(o => nameSimilarity(o.name, redName) > 0.4)?.price;
      const blueOdds = h2h.outcomes.find(o => nameSimilarity(o.name, blueName) > 0.4)?.price;
      if (!redOdds || !blueOdds) continue;

      await sb.from('fights').update({
        red_odds: Math.round(redOdds * 100) / 100,
        blue_odds: Math.round(blueOdds * 100) / 100,
      }).eq('id', fight.id);

      log(`  📊 ${redName} (${redOdds}) vs ${blueName} (${blueOdds})`);
      updated++;
    }

    log(`✅ ${updated}/${fights.length} კოეფიციენტი განახლდა`);
    if (updated > 0) await sendTelegram(`📊 <b>კოეფიციენტები განახლდა</b>\n\n${updated}/${fights.length} ბრძოლა`);
    return updated;
  } catch (e) {
    log(`⚠ Odds API შეცდომა: ${e.message}`);
    return 0;
  }
}

// ── STEP 3: ESPN შედეგები + Settlement ──────────────────────

async function fetchResultsAndSettle(eventId, eventDate, eventName) {
  const dateStr = new Date(eventDate).toISOString().slice(0, 10).replace(/-/g, '');

  log('📡 ESPN-დან შედეგების წამოღება...');
  let espnData;
  try {
    espnData = await fetchJSON(`${ESPN_BASE}?dates=${dateStr}`);
  } catch (e) {
    log(`⚠ ESPN შეცდომა: ${e.message}`);
    return;
  }

  if (!espnData.events || !espnData.events.length) { log('ESPN: ივენთი ვერ მოიძებნა'); return; }

  // ორმაგი card-ის დღეს სწორ ივენთს სახელით ვირჩევთ (events[0] შეიძლება სხვა card იყოს)
  const event = (eventName && espnData.events.find(e => e.name === eventName)) || espnData.events[0];
  if (eventName && event.name !== eventName) log(`⚠ ESPN-ზე "${eventName}" ვერ მოიძებნა — ვიყენებ events[0]-ს: ${event.name}`);
  const espnState = event.status?.type?.state;
  log(`ESPN სტატუსი: ${event.status?.type?.description || espnState}`);

  if (espnState === 'pre') { log('ივენთი ჯერ არ დაწყებულა'); return; }

  const { data: dbFights } = await sb.from('fights')
    .select('id,status,is_voided,result_winner,red_fighter_id,blue_fighter_id,red:fighters!red_fighter_id(name,espn_id),blue:fighters!blue_fighter_id(name,espn_id)')
    .eq('event_id', eventId);

  if (!dbFights) return;

  // დამთხვევა სახელით (წყვილით) — espn_id ხშირად ძველია/იცვლება, ID-only match შედეგებს კარგავდა.
  // ფუნქციის დონეზეა (არა loop-ში) — void-დეტექციის loop-საც სჭირდება იგივე ნორმალიზაცია.
  const _nnm = (x) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

  let resultsUpdated = 0;
  let voidedCount = 0;
  const handledIds = new Set();   // ამ გაშვებაზე შედეგ/ვოიდ-მიღებული ბრძოლები — sweep-მა რომ არ გადააკეთოს
  for (const comp of event.competitions) {
    if (comp.status?.type?.state !== 'post') continue;
    const winner = comp.competitors.find(c => c.winner);
    if (!winner) continue;

    const winnerName = winner.athlete?.fullName || '';
    const method = parseESPNMethod(comp);
    const round  = comp.status?.period || '';
    const time   = comp.status?.displayClock || '';

    const espnNames = (comp.competitors || []).map(c => _nnm(c.athlete?.fullName)).filter(Boolean);
    if (espnNames.length < 2) {
      log(`  ⚠ ESPN competitor სახელები აკლია ("${winnerName}") — გამოტოვება`);
      continue;
    }
    const espnPairKey = [...espnNames].sort().join('|');
    // (1) პირველი სრული pass: არა-void ბრძოლა იმავე წყვილით (ორივე მებრძოლის სახელით).
    // განზრახ ორი ცალკე pass-ია (არა ერთიანი sameBout) — ეს არის გამარჯვებულის მინიჭების კოდი,
    // და iteration order არ უნდა წყვეტდეს რომელი ჩანაწერი მოიგოს, თუ ერთი ID-ით ემთხვევა, მეორე სახელით.
    let match = dbFights.find(f => !f.is_voided &&
      [_nnm(f.red?.name), _nnm(f.blue?.name)].sort().join('|') === espnPairKey);
    // (2) fallback — espn_id-ით (ორივე მხარე), თუ სახელი ოდნავ განსხვავდება
    if (!match) {
      const ids = (comp.competitors || []).map(c => String(c.id || '')).filter(Boolean);
      match = dbFights.find(f => !f.is_voided &&
        f.red?.espn_id && f.blue?.espn_id &&
        ids.includes(String(f.red.espn_id)) && ids.includes(String(f.blue.espn_id)));
    }
    if (!match) {
      log(`  ⚠ ბრძოლა წყვილით ვერ დაემთხვა (winner: "${winnerName}") — გამოტოვება`);
      continue;
    }

    // გამარჯვებული — პირველ რიგში espn_id-ით (ESPN-ზე სახელი შეიძლება შეიცვალოს/განსხვავდებოდეს
    // DB-ში არსებულისგან — fights.id ზუსტად იმიტომ დაემთხვა ზემოთ ID fallback-ით);
    // name-ით მხოლოდ მაშინ, თუ ID ვერ გამოიყენება (espn_id აკლია/არ ემთხვევა).
    const winnerId = String(winner.id || '');
    let exactWinner = null, matchedBy = '';
    if (winnerId && match.red?.espn_id && winnerId === String(match.red.espn_id))       { exactWinner = match.red.name; matchedBy = 'ID'; }
    else if (winnerId && match.blue?.espn_id && winnerId === String(match.blue.espn_id)) { exactWinner = match.blue.name; matchedBy = 'ID'; }
    if (!exactWinner) {
      const wn = _nnm(winnerName);
      const redN = _nnm(match.red?.name), blueN = _nnm(match.blue?.name);
      if (wn && (wn === redN || redN.includes(wn) || wn.includes(redN)))       { exactWinner = match.red.name; matchedBy = 'სახელი'; }
      else if (wn && (wn === blueN || blueN.includes(wn) || wn.includes(blueN))) { exactWinner = match.blue.name; matchedBy = 'სახელი'; }
    }
    if (!exactWinner) {
      log(`  ⚠ გამარჯვებული "${winnerName}" ვერ დაემთხვა მხარეებს — გამოტოვება`);
      continue;
    }

    await sb.from('fights').update({
      status: 'completed', result_winner: exactWinner, result_method: method,
      result_round: round ? parseInt(round) : null, result_time: time || null,
    }).eq('id', match.id);
    handledIds.add(match.id);

    log(`  🏆 ${match.red?.name} vs ${match.blue?.name} → ${exactWinner} (${method} R${round}) [${matchedBy}✓]`);
    resultsUpdated++;
  }
  // ── გაუქმებული/მოხსნილი ბრძოლების ავტო-ვოიდი ──
  // მხოლოდ როცა მთელი ივენთი დასრულებულია (espnState === 'post'). DB-ში ჯერ კიდევ
  // 'upcoming' ბრძოლა, რომელსაც ESPN card-ზე შედეგი არ აქვს (მოხსნილი / canceled /
  // no contest / draw) → ვნეიტრალებთ (is_voided:true); settlement-ი stake-ს დააბრუნებს.
  if (espnState === 'post') {
    // card-ზე მყოფი ყველა მებრძოლის id/სახელი ცალ-ცალკე (წყვილის მიუხედავად) — რომ განვასხვაოთ
    // "ოპონენტი შეიცვალა" (ერთი მხარე მაინც კვლავ card-ზეა) vs "ვერცერთი ვერ მოიძებნა"
    // (უფრო საეჭვო — შეიძლება ESPN-ის მხრიდან მონაცემის პრობლემა იყოს, არა რეალური გაუქმება).
    const cardIds = new Set();
    const cardNames = new Set();
    for (const c of event.competitions) {
      for (const x of (c.competitors || [])) {
        if (x.id) cardIds.add(String(x.id));
        const nm = _nnm(x.athlete?.fullName);
        if (nm) cardNames.add(nm);
      }
    }

    for (const f of dbFights) {
      if (f.status !== 'upcoming' || handledIds.has(f.id)) continue;   // უკვე გადაწყვეტილია (ახლა ან წინა გაშვებაზე)
      const rid = String(f.red?.espn_id || '');
      const bid = String(f.blue?.espn_id || '');
      const rName = _nnm(f.red?.name);
      const bName = _nnm(f.blue?.name);
      // sameBout-ს სჭირდება ან ორივე id, ან ორივე სახელი — ვტოვებთ მხოლოდ თუ არც ერთი წყვილი არ გვაქვს
      const haveIdPair = !!(rid && bid);
      const haveNamePair = !!(rName && bName);
      if (!haveIdPair && !haveNamePair) { log(`  ⚠ ვოიდის შემოწმება ვერ ხერხდება (არც espn_id და არც სახელი სრულია): ${f.red?.name} vs ${f.blue?.name}`); continue; }

      // "card-ზეა" მხოლოდ თუ ორივე მხარე ემთხვევა (id-ით ან სახელით) — იხ. sameBout().
      // ერთი ID-ს OR-მატჩი ამას გამოტოვებდა, თუ headliner დარჩა, ოპონენტი კი შეიცვალა.
      const comp = event.competitions.find(c => {
        const cIds = (c.competitors || []).map(x => String(x.id || ''));
        const cNames = (c.competitors || []).map(x => _nnm(x.athlete?.fullName)).filter(Boolean);
        return sameBout([rid, bid], [rName, bName], cIds, cNames);
      });

      let doVoid = false, reason = '';
      if (!comp) {
        // წყვილი აღარ არსებობს, მაგრამ შეიძლება ერთი (ან ორივე) მხარე ცალ-ცალკე მაინც იყოს
        // card-ზე, სხვა ოპონენტთან — ეს არის ჩანაცვლება, არა სრული გაუქმება.
        const redOn  = (rid && cardIds.has(rid)) || (rName && cardNames.has(rName));
        const blueOn = (bid && cardIds.has(bid)) || (bName && cardNames.has(bName));
        doVoid = true;
        reason = (redOn || blueOn)
          ? 'ერთი მებრძოლი კვლავ card-ზეა, ოპონენტი შეიცვალა (ჩანაცვლება)'
          : 'ვერცერთი მებრძოლი ვერ მოიძებნა card-ზე (საეჭვო — შესაძლოა ESPN-ის მონაცემის პრობლემა იყოს)';
      } else {
        const tname = (comp.status?.type?.name || '').toUpperCase();
        const tdesc = (comp.status?.type?.description || '').toLowerCase();
        const cstate = comp.status?.type?.state;
        const hasWinner = (comp.competitors || []).some(c => c.winner);
        if (tname.includes('CANCEL') || tname.includes('POSTPON') || tdesc.includes('cancel') || tdesc.includes('postpon')) {
          doVoid = true; reason = 'ESPN: canceled/postponed';
        } else if (cstate === 'post' && !hasWinner) {
          doVoid = true; reason = 'დასრულდა გამარჯვებულის გარეშე (no contest / draw)';
        }
        // სხვა შემთხვევაში (ჯერ არ დამთავრებულა) — ხელს არ ვახლებთ
      }

      if (doVoid) {
        await sb.from('fights').update({ status: 'completed', is_voided: true }).eq('id', f.id);
        handledIds.add(f.id);
        log(`  ⚖️ ავტო-ვოიდი: ${f.red?.name} vs ${f.blue?.name} — ${reason}`);
        await sendTelegram(`⚖️ <b>ბრძოლა ნეიტრალდა (void)</b>\n\n${f.red?.name} vs ${f.blue?.name}\nმიზეზი: ${reason}\n\n➡️ stake settlement-ზე დაბრუნდება.`);
        voidedCount++;
      }
    }
  }

  if (voidedCount > 0) log(`⚖️ ${voidedCount} ბრძოლა ნეიტრალდა (ჩანაცვლება/გაუქმება)`);

  if (resultsUpdated === 0) {
    log('ახალი შედეგი ვერ მოიძებნა — მაგრამ settlement მაინც ვცადოთ (pending ბილეთებისთვის)');
  } else {
    log(`${resultsUpdated} შედეგი განახლდა — settlement იწყება...`);
  }

  // ── #5: Settlement მთლიანად სერვერზე, ერთ ატომურ ტრანზაქციაში ──
  // settle_event_tickets (SECURITY DEFINER RPC): selections + tickets + score +
  // score_history + refund + ივენთის completed — ან ყველაფერი იწერება, ან არაფერი.
  // ორჯერ გაშვება უსაფრთხოა (pending ფილტრი + score_history.ticket_id unique).
  const { data: settleRes, error: settleErr } = await sb.rpc('settle_event_tickets', { p_event_id: eventId });
  if (settleErr || !settleRes || !settleRes.ok) {
    log(`❌ Settlement RPC ჩავარდა: ${settleRes?.error || settleErr?.message || 'უცნობი შეცდომა'}`);
    await sendTelegram(`🚨 <b>Settlement RPC ჩავარდა</b>\n\n<code>${(settleRes?.error || settleErr?.message || '').slice(0, 300)}</code>\n\n➡️ საჭიროა ხელით შემოწმება.`);
    return;
  }

  log(`✅ Settlement: ${settleRes.won} მოგებული | ${settleRes.lost} წაგებული | ${settleRes.skipped} გამოტოვებული | ${settleRes.voided} სრული void${settleRes.unmatched_winner > 0 ? ` | ⚠ ${settleRes.unmatched_winner} leg-ზე გამარჯვებულის სახელი ვერ დაემთხვა` : ''}`);
  await sendTelegram(`🏁 <b>Settlement დასრულდა</b>\n\n✅ ${settleRes.won} მოგებული\n❌ ${settleRes.lost} წაგებული\n⏭ ${settleRes.skipped} გამოტოვებული${settleRes.voided > 0 ? `\n↩️ ${settleRes.voided} სრული void (stake დაბრუნდა)` : ''}${settleRes.unmatched_winner > 0 ? `\n🚨 ${settleRes.unmatched_winner} leg: result_winner სახელი მებრძოლებს არ ემთხვევა — ხელით შეამოწმე!` : ''}`);

  // ── გადაუჭრელი ბრძოლების გაფრთხილება — მხოლოდ როცა მთელი card დასრულებულია ──
  // Telegram-ზე ერთხელ იგზავნება და აღარ მეორდება ყოველ 15 წუთში: app_state-ში ვინახავთ
  // ბოლოს გაგზავნილ სიას და ვაგზავნით მხოლოდ მაშინ, როცა სია შეიცვალა; ცარიელზე — ვასუფთავებთ.
  if (espnState === 'post') {
    const unresolved = (dbFights || []).filter(f => !f.is_voided && !handledIds.has(f.id) && !f.result_winner);
    const stateKey = `unmatched_fights_${eventId}`;
    const { data: stateRow } = await sb.from('app_state').select('value').eq('key', stateKey).maybeSingle();
    const prevValue = stateRow?.value || '';

    if (unresolved.length > 0) {
      const names = unresolved.map(f => `${f.red?.name || '?'} vs ${f.blue?.name || '?'}`).sort();
      const newValue = names.join('|');
      if (newValue !== prevValue) {
        await sb.from('app_state').upsert({ key: stateKey, value: newValue, updated_at: new Date().toISOString() });
        await sendTelegram(`🚨 <b>ბრძოლის შედეგი ვერ დადგინდა</b>\n\nავტომატურმა დამთხვევამ ვერ იმუშავა — საჭიროა ხელით შემოწმება:\n${names.map(n => `• ${n}`).join('\n')}`);
      }
    } else if (prevValue) {
      await sb.from('app_state').delete().eq('key', stateKey);
    }
  }
}

// ── STEP 4: Google Sheets Backup ─────────────────────────────

function getBackupSlot() {
  const days = ['კვ', 'ორშ', 'სამ', 'ოთხ', 'ხუთ', 'პარ', 'შაბ'];
  const now = new Date();
  const day = days[now.getUTCDay()];
  const half = now.getUTCHours() < 12 ? '00' : '12';
  return `${day}_${half}`;
}

// #6: slot-based dedupe app_state ცხრილში — cron drift-ზე მდგრადი:
// თითო 12-საათიან slot-ში backup ზუსტად ერთხელ ეშვება, minute-ზე დამოკიდებულების გარეშე.
async function shouldRunBackup() {
  const slot = getBackupSlot();
  const { data } = await sb.from('app_state').select('value').eq('key', 'last_backup_slot').maybeSingle();
  return data?.value !== slot;
}

async function markBackupDone() {
  await sb.from('app_state').upsert({ key: 'last_backup_slot', value: getBackupSlot(), updated_at: new Date().toISOString() });
}

async function backupToSheets(eventName) {
  if (!BACKUP_SHEET_URL) { log('⏭ Backup URL არ არის — გამოტოვება'); return; }
  log('📋 Google Sheets backup...');

  try {
    const slot = getBackupSlot();

    const { data: users } = await sb.from('users').select('nick,email,balance,score,icon,created_at');

    const { data: tickets } = await sb.from('tickets')
      .select('id,type,stake,total_odds,potential_win,status,placed_at,settled_at,user:users!user_id(nick),event:events!event_id(name)');

    const { data: selections } = await sb.from('ticket_selections')
      .select('ticket_id,fight_id,picked_fighter,picked_round,picked_method,odds,result,fight:fights!fight_id(red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name))');

    const { data: events } = await sb.from('events').select('id,name,location,event_date,status');

    const { data: fights } = await sb.from('fights')
      .select('id,weight_class,red_odds,blue_odds,result_winner,result_method,result_round,status,event:events!event_id(name),red:fighters!red_fighter_id(name),blue:fighters!blue_fighter_id(name)');

    const { data: leaderboard } = await sb.from('score_history')
      .select('amount,created_at,user:users!user_id(nick)');

    const payload = {
      slot,
      event_name: eventName || '',
      users: users || [],
      tickets: (tickets || []).map(t => ({
        ...t, nick: t.user?.nick || '', event_name: t.event?.name || ''
      })),
      selections: (selections || []).map(s => ({
        ...s, fight_name: `${s.fight?.red?.name || '?'} vs ${s.fight?.blue?.name || '?'}`
      })),
      events: events || [],
      fights: (fights || []).map(f => ({
        ...f, event_name: f.event?.name || '', red_name: f.red?.name || '', blue_name: f.blue?.name || ''
      })),
      leaderboard: (leaderboard || []).map(l => ({
        ...l, nick: l.user?.nick || ''
      })),
    };

    const res = await fetch(BACKUP_SHEET_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const result = await res.json();
    if (result.success) log(`✅ Backup შენახულია (slot: ${slot})`);
    else log(`⚠ Backup შეცდომა: ${result.error || 'unknown'}`);

  } catch (e) {
    log(`⚠ Backup failed: ${e.message}`);
  }
}

// ── MAIN ─────────────────────────────────────────────────────

async function settlementSweep() {
  try {
    const weekAgo = new Date(Date.now() - 7 * 24 * 3600000).toISOString();
    const { data: events } = await sb.from('events')
      .select('id,name,event_date,status')
      .gte('event_date', weekAgo)
      .order('event_date', { ascending: false });

    if (!events || events.length === 0) return;

    for (const ev of events) {
      const { data: pendingTickets } = await sb.from('tickets')
        .select('id').eq('event_id', ev.id).eq('status', 'pending').is('settled_at', null).limit(1);
      if (!pendingTickets || pendingTickets.length === 0) continue;

      const { data: completedFights } = await sb.from('fights')
        .select('id').eq('event_id', ev.id).eq('status', 'completed').limit(1);
      if (!completedFights || completedFights.length === 0) continue;

      log(`🧹 Settlement sweep: ${ev.name} (pending ბილეთები ნაპოვნია)`);
      await fetchResultsAndSettle(ev.id, ev.event_date, ev.name);
    }
  } catch (e) {
    log(`⚠ settlementSweep შეცდომა: ${e.message}`);
  }
}

async function main() {
  log('========================================');
  log('UFC Fantasy — Auto Script Started');
  log('========================================');

  await settlementSweep();

  const { data: upcomingEvents } = await sb.from('events')
    .select('id,name,event_date,status')
    .eq('status', 'upcoming')
    .order('event_date', { ascending: true })
    .limit(1);

  const upcoming = upcomingEvents?.[0];

  if (!upcoming) {
    // ახალი ივენთი იქმნება, როცა ბოლო ივენთის settlement-იდან (completed_at) 1 საათი გავიდა.
    // (ორშაბათის შეზღუდვა მოხსნილია — ივენთი ავტომატურად მოდის settlement-იდან 1 საათში.)
    const { data: lastCompleted } = await sb.from('events')
      .select('id,name,completed_at,event_date,status')
      .eq('status', 'completed')
      .order('completed_at', { ascending: false, nullsFirst: false })
      .limit(1);

    const last = lastCompleted?.[0];
    if (last) {
      // completed_at fallback — ძველ ივენთს თუ არ აქვს, event_date-ს ვიყენებთ
      const completedTime = last.completed_at ? new Date(last.completed_at).getTime()
                                              : new Date(last.event_date).getTime();
      const hoursSince = (Date.now() - completedTime) / 3600000;
      if (hoursSince < 1) {
        log(`⏳ ბოლო ივენთი დასრულდა ${Math.round(hoursSince * 60)} წუთის წინ — ახალ ივენთამდე ${Math.round((1 - hoursSince) * 60)} წუთი (შედეგები ჩანს საიტზე)`);
        return;
      }
      log(`✅ ბოლო ივენთის settlement-იდან ${hoursSince.toFixed(1)} საათი გავიდა — ვქმნით ახალ ივენთს`);
    } else {
      log('📭 completed ივენთი არ არის — ვცდით ახალი ივენთის შექმნას');
    }

    log('🔍 ESPN-დან შემდეგი ივენთის ძებნა...');
    const espnData = await findNextESPNEvent();
    if (espnData) {
      const eventId = await createEventFromESPN(espnData);
      if (eventId && ODDS_API_KEY) {
        log('📊 კოეფიციენტების წამოღება...');
        const nOdds = await updateOdds(eventId);
        if (nOdds > 0) await sb.from('events').update({ odds_updated_at: new Date().toISOString() }).eq('id', eventId);   // #8: timestamp რომ მომდევნო ციკლმა ზედმეტად არ განაახლოს
      }
    } else {
      log('📭 მომდევნო 30 დღეში UFC ივენთი ვერ მოიძებნა — შემდეგ გაშვებაზე ისევ ვცდით');
    }
    return;
  }

  const eventDate = new Date(upcoming.event_date);
  const hoursUntil = (eventDate.getTime() - Date.now()) / 3600000;
  log(`📅 ${upcoming.name}`);
  log(`⏰ ${hoursUntil > 0 ? Math.round(hoursUntil) + ' საათი დარჩა' : 'ივენთი დასრულდა ' + Math.abs(Math.round(hoursUntil)) + ' საათის წინ'}`);

  if (hoursUntil > 1) {
    // ბრძოლების card-ის ყოველდღიური სინქრონი: ახალი bout-ები ემატება, მოხსნილი/ჩანაცვლებული ნეიტრალდება (წინასწარი ვოიდი)
    const nChanged = await syncNewFights(upcoming.id, upcoming.name, upcoming.event_date);
    if (nChanged > 0) log(`🔄 ${nChanged} ცვლილება ბრძოლების card-ში (დამატება/ვოიდი)`);

    // #6: ფიქსირებული საათის ფანჯრის (hour∈{7,19} && minute<30) ნაცვლად timestamp —
    // GitHub Actions-ის cron-ის დაგვიანება განახლებას ვეღარ ააცდენს.
    // წესი: განახლდეს თუ არასდროს განახლებულა ან ბოლოდან ≥11 საათი გავიდა (დღეში ~2-ჯერ).
    const { data: evRow } = await sb.from('events').select('odds_updated_at').eq('id', upcoming.id).maybeSingle();
    const lastOddsMs = evRow?.odds_updated_at ? new Date(evRow.odds_updated_at).getTime() : 0;
    const hoursSinceOdds = (Date.now() - lastOddsMs) / 3600000;
    if (ODDS_API_KEY && hoursSinceOdds >= 11) {
      log(`📊 კოეფიციენტების განახლება (ბოლო: ${lastOddsMs ? Math.round(hoursSinceOdds) + ' სთ წინ' : 'არასდროს'})...`);
      const nOdds = await updateOdds(upcoming.id);
      if (nOdds > 0) await sb.from('events').update({ odds_updated_at: new Date().toISOString() }).eq('id', upcoming.id);
      else log('⚠ Odds API-მ 0 განაახლა — timestamp არ ჩაიწერა, შემდეგ გაშვებაზე ისევ ვცდით');
    } else if (ODDS_API_KEY) {
      log(`⏳ კოეფ. განახლდა ${Math.round(hoursSinceOdds)} სთ წინ — შემდეგი განახლება ≥11 სთ-ზე`);
    }

    if (await shouldRunBackup()) {
      await backupToSheets(upcoming.name);
      await markBackupDone();
    }

    return;
  }

  // ── ცოცხალი რეჟიმი: ივენთი დაიწყო (ან ≤1სთ-ია დარჩენილი) ──
  // ყოველ გაშვებაზე: ESPN შედეგები + settlement:
  //   • დასრულებული ბრძოლა → completed + result_winner (საიტზე ცოცხლად გამწვანება)
  //   • მებრძოლის ჩანაცვლება / ბრძოლის გაუქმება → void ცოცხლად
  //   • settle_event_tickets idempotent-ია — მხოლოდ სრულად გადაწყვეტილ ბილეთს ხურავს
  //     (ნაწილობრივი parlay pending რჩება, სანამ მისი ყველა ბრძოლა არ დასრულდება)
  // თუ ESPN-ზე ჯერ არ დაწყებულა (state='pre') → fetchResultsAndSettle მალევე ბრუნდება.
  log('🔴 ცოცხალი რეჟიმი — ESPN შედეგები + settlement');
  await fetchResultsAndSettle(upcoming.id, upcoming.event_date, upcoming.name);

  // backup — slot-ით შეზღუდული, რომ ცოცხალ ციკლში ყოველ გაშვებაზე არ დაიტვირთოს
  if (await shouldRunBackup()) {
    await backupToSheets(upcoming.name);
    await markBackupDone();
  }
}

main()
  .then(() => log('✅ Auto script finished'))
  .catch(async (e) => {
    log(`❌ Fatal error: ${e.message}`);
    // ერრორი ტელეგრამზე — რომ ხელით მიხედვა შესაძლ იყოს
    try {
      await sendTelegram(`🚨 <b>auto.js ჩავარდა (Fatal error)</b>\n\n<code>${(e.message || String(e)).slice(0, 500)}</code>\n\n➡️ საჭიროა ხელით შემოწმება. settlement შესაძლოა არ დასრულებულა.`);
    } catch (_) { /* თუ telegram-იც ჩავარდა, აღარაფერი გვრჩება ლოგის გარდა */ }
    process.exit(1);
  });
