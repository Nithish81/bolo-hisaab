# Bolo Hisaab · బోలో హిసాబ్ · बोलो हिसाब

**A spoken wage ledger for daily-wage work.** The employer (a mestri on a building site, or a farmer) speaks the day's hisaab in their own language: who came, half day, absent, advance, payment. Each worker then hears a voice receipt **in their own language** and taps **Correct ✅ or Wrong ❌**.

> Built for the Wispr Flow × Scaler HackOS hackathon (Round 2 prototype).
>
> **Try it live:** https://bolo-hisaab.onrender.com (free hosting: the first visit after a quiet spell can take ~50 s to wake up). Use Chrome or Edge; Edge has Telugu/Hindi voices built in.

## Why

In India, daily-wage accounts often live in one person's memory or a notebook nobody else can read. When the employer speaks Telugu and the workers speak Hindi, the language gap turns every payday into an argument: how many days, how much advance, what's still due. Bolo Hisaab makes the hisaab **spoken, shared and confirmed every day**, so disputes surface on day one, not at month end.

## Run it (one command)

```bash
git clone https://github.com/Nithish81/bolo-hisaab.git
cd bolo-hisaab
docker compose up --build
```

Open **http://localhost:3000**. The app starts with 6 demo workers and 3 days of history.

- **Port 3000 already in use?** Run `PORT=3001 docker compose up --build` and open http://localhost:3001.

- **No keys, no `.env` needed.** Everything works out of the box.
- **Voice input** needs **Chrome or Edge**, and the microphone works on `http://localhost`. In other browsers, type or use **Try an example**.
- Without Docker: `npm start` (Node 18+, no `npm install` needed: zero dependencies).
- Tests: `npm test`

## How to try it (2 minutes)

1. **Today** tab → pick *I speak: Telugu* (or Hindi/English…) → tap 🎙️ and say, for example:
   - Telugu: `అందరూ వచ్చారు, లక్ష్మి సగం రోజు, మురుగన్ రాలేదు. రమేష్ కి 500 అడ్వాన్స్ ఇచ్చాను`
   - Hindi: `सब आए, राजू आधा दिन, मुरुगन नहीं आया, रमेश को 500 एडवांस दिया`
   - English: `Everyone came, Lakshmi half day, Murugan absent, Ramesh 500 advance`

   …or just press **💡 Example**, or tap **⌨️ Type / edit** to type.
   - Change your mind mid-sentence? Just say it: *"I gave him 500… no, not 500, 200"*. The last thing you say wins.
   - New worker? Say their name and the app offers **＋ Add Gopal** in one tap. On the Workers tab you can add someone by saying *"Gopal, Hindi, 600"*.
2. Check the table (edit anything), then **Confirm & make receipts**.
3. Press **🔊 Play** to hear a worker's receipt in *their* language, or **Open worker view**. This is the page the worker opens on their phone from WhatsApp; it reads itself aloud. Tap ✅ or ❌. On ❌ the worker picks *what* is wrong (days, acres, amount, work type, money not received) and says the right number.
4. **💸 Payday** shows who is owed what, most owed first. Pay the full balance in one tap, any other amount, or by voice. **Days** shows every spoken day word for word, with each worker's answer and any complaint to fix.

## 💸 Payday: Earned − Paid = Balance

Farms have no fixed payday, so the app keeps a running balance per worker. An advance is simply a payment before the work.

- **One tap** pays the full balance; **Other amount** pays anything (with a 🎙️ beside the box). An **Undo** toast replaces "are you sure?" boxes.
- **Pay by voice:** *"రాజుకి పదిహేను వందలు ఇచ్చాను, లక్ష్మికి మొత్తం"* ("gave Raju fifteen hundred, Lakshmi the full amount"), *"Suresh 500 bonus"*, *"అందరికీ మొత్తం ఇచ్చాను"* ("paid everyone in full") → a check list → spoken read-back → Pay.
- **Paying more than owed** is spoken and shown in red: *"రాజుకి మీరు ఇవ్వాల్సింది పదమూడు వందలు, కానీ పదిహేను వందలు ఇస్తున్నారు. రెండు వందలు అడ్వాన్స్‌కి వెళ్తుంది."* ("you owe Raju thirteen hundred but are paying fifteen hundred; two hundred becomes an advance").
- A **bonus** is a gift: it shows on the receipt and never reduces wages owed.
- Every payment becomes a receipt the worker checks with ✅ / ❌.

## Built so mistakes get caught, not saved

Speech recognition in Telugu will sometimes mishear a number. The goal is not "zero mistakes" but **no wrong amount saved without a person noticing**:

- **Every number as people say it:** 1–99 in Telugu, Hindi and English (పదిహేను వందలు, पच्चीस सौ, fifteen hundred), halves (రెండున్నర, ढाई, साढ़े तीन सौ), "2 వేల 500", "two point five". Tested from ₹10 to ₹3 lakh in all three languages.
- **Best of five guesses:** the speech engine returns up to five guesses; the app picks the one with a known worker and an amount close to what is owed.
- **Read-back the way people talk:** amounts are spoken as words ("పదిహేను వందల రూపాయలు"), phone numbers digit by digit, so every phone and browser voice says the same thing.
- **🎙️ on every row:** fix one person's amount or name by voice without repeating the whole day.
- **Play ⇄ Stop** on every 🔊.

## When a worker says ❌

The worker answers in their own language with big buttons and their voice (Tamil *இரண்டரை*, Kannada *ಎರಡೂವರೆ*, Marathi *अडीच*… all understood). The owner sees and hears it in **their** language: *"మురుగన్, 7 డిసెంబర్: ఎకరాలు తప్పు అంటున్నారు. 3 కాదు, 2.5 అంటున్నారు."* ("Murugan, 7 Dec: says the acres are wrong — not 3, 2.5"). A red count on the Days tab and a card on Today make sure it is not missed. **✏️ Fix** opens that line with the worker's figure filled in; saving writes the corrected line and sends the worker a new receipt.

## Speaks your language

Pick **Telugu, Hindi or English** in the 🗣️ chip (or Settings) and the whole app switches at once: every screen, the voice input, and the spoken **read-back** ("here's what I understood…") before you confirm. Workers always get receipts in **their own** language (7 languages).

## Crops, work and rates (farm-ready)

Farm wages depend on the work: some are **per day**, some **per acre**. Bolo Hisaab ships with real rates from a family farm in Nagaram village, Hanumakonda district, Telangana:

| Crop | Work | Rate |
|---|---|---|
| General | గుంటుక కొట్టుడు (harrowing) | ₹1,000 / acre |
| General | మందు కొట్టుడు (spraying) | ₹600 / acre |
| Maize | నాగలి దున్నుడు (ploughing) | ₹2,000 / acre |
| Paddy | గొర్రు కొట్టుడు (seed drilling) | ₹2,000 / acre |
| Paddy | నాటు వేసుడు (transplanting) | ₹500 / day |
| Cotton | రోజు కూలి (daily wage) | ₹500 / day |
| Cotton | కలుపు తీయుడు / గడ్డి కలుపు (weeding) | ₹300 / day |

Say it the way farmers do: *"ఈ రోజు పత్తిలో అందరూ వచ్చారు, మల్లేష్ రెండున్నర ఎకరాలు గుంటుక కొట్టుడు"* ("today everyone came for cotton; Mallesh did 2½ acres of harrowing"). The app sets cotton daily wage for everyone, and 2.5 acres × ₹1,000 for Mallesh. Add your own crop or work by voice: *"మిరప కోత, ఎకరానికి 3000, మిరప"* ("chilli picking, 3000 per acre, chilli"). Receipts name the work in each worker's own language. Every input box has a 🔊 button that reads it aloud.

## మాట / बात / Talk: when you don't share a language

At a house build the owner's family often speaks only Telugu while the migrant workers speak only Hindi. The **Talk** tab gives each person their own big mic: you speak Telugu, the phone says it in Hindi; the worker answers in Hindi, the phone says it in Telugu.

- **Quick phrases (always works, no key):** about 45 site and farm phrases in Telugu, Hindi and English ("When will this work be done?", "Did you eat?", "Where did he go?", "Is the cement over?", "Be careful"…). Say one in your own words; the app matches it to the closest phrase, or tap it.
- **Any sentence:** uses the browser's free on-device translator (Chrome / Edge on desktop), or an AI model if `LLM_API_KEY` is set. Otherwise it suggests the closest phrases.

## What's inside

| Part | How it works | Needs a key? |
|---|---|---|
| Voice input, 12 Indian languages | Browser Web Speech API (te-IN, hi-IN, ta-IN, kn-IN, mr-IN, bn-IN, gu-IN, ml-IN, pa-IN, or-IN, ur-IN, en-IN) | No |
| Understanding the speech | Built-in parser (`public/js/parser.js`): transliterates any Indic script to Latin with one table (all Indic Unicode blocks share a layout), normalises spelling so `Ramesh` = `రమేష్` = `रमेश`, fuzzy-matches worker names (with case suffixes like `-కి`, `-को`), and understands half/full/absent/advance/paid/"everyone came"/"3 days" plus number words (`पाँच सौ`, `రెండు వేలు`) | No |
| Voice receipts in 7 languages | Pre-written templates (`public/js/i18n.js`): Telugu, Hindi, Tamil, Kannada, Marathi, Bengali, English, read aloud by the browser voice | No |
| Screens in the employer's language | `public/js/ui-text.js`: every label in Telugu, Hindi, English, plus the spoken read-back | No |
| Ledger | Node.js server, JSON file store with atomic writes, running balance = earned − advances − payments | No |
| *Optional:* AI parser | Any OpenAI-compatible API via `LLM_API_KEY`, for free-form speech the rules miss. Falls back to the built-in parser on any error | Optional |
| *Optional:* natural voices | Sarvam AI Bulbul TTS via `SARVAM_API_KEY`. Falls back to the browser voice | Optional |

If an optional key is not set, the app shows **"key not set"** in Settings and keeps working on the free path.

## Optional keys

```bash
cp .env.example .env   # then fill in the keys you have
docker compose up --build
```

## Project layout

```
server/index.js    HTTP server + JSON API (no dependencies)
server/store.js    ledger, balances, receipts, atomic JSON storage
server/ai.js       optional LLM parser + Sarvam TTS (off without keys)
server/seed.js     demo workers and history
public/js/parser.js  multilingual spoken-day parser (browser + Node)
public/js/i18n.js    worker receipt templates in 7 languages
public/js/phrases.js site phrasebook (te/hi/en) + spoken-phrase matcher
public/js/ui-text.js employer screens in Telugu / Hindi / English + read-back
public/js/voice.js   speech recognition + speech synthesis wrappers
public/js/app.js     employer screens + worker receipt page
test/              parser and API tests (node --test)
```

## API (short)

`GET /api/state` · `POST /api/workers` · `PUT /api/workers/:id` · `GET /api/workers/:id` · `POST /api/days` · `POST /api/days/:id/void` · `POST /api/settle` · `POST /api/pay` · `GET /api/receipts/:token` · `POST /api/receipts/:token/respond` (status, reason, correct, comment) · `POST /api/receipts/:token/fix` · `GET /api/ai/status` · `POST /api/ai/parse` · `POST /api/ai/tts` · `POST /api/demo/reset`

## Roadmap

Done for the finale: Payday with running balances, voice accuracy (numbers, best-guess picking, row fixes), worker corrections with one-tap Fix, names and speech in the owner's language.

Next:
- Installable phone app (PWA), text-size setting, live mic level, first-run guide
- Permanent cloud storage (Postgres) and a separate ledger per farmer
- WhatsApp voice-note receipts sent automatically, plus an IVR phone call for workers without smartphones
- Optional Indian-language speech engine (e.g. Sarvam) for higher accuracy; translation of workers' free-text notes
- UPI payment links, multiple sites/farms

## License

MIT
