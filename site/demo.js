// A small copy of the app's subtitle window. Every translation was made by VoxNexus-MT-0.6B, the
// model the app was built with, and none was corrected by hand.
const SENTENCES = {
  en: [
    {
      none: 'The water boils faster if you put the lid on.',
      my: 'အဖုံးကို တင်ထားရင် ရေက ပိုမြန်မြန် ဆူလာပါတယ်။',
      ja: '蓋をすると、水がより早く沸騰します。',
      ko: '뚜껑을 닫으면 물이 더 빨리 끓습니다.',
      'zh-Hans': '如果盖上盖子，水会更快沸腾。',
      hi: 'यदि आप ढक्कन लगा दें, तो पानी जल्दी ही उबलने लगता है।',
      id: 'Air akan mendidih lebih cepat jika ditutup dengan penutup.',
      es: 'El agua hierve más rápido si se coloca la tapa.',
    },
    {
      none: 'Don’t add the salt until the noodles are soft.',
      my: 'ခေါက်ဆွဲများ ပျော့လာသည်အထိ ဆားမထည့်ပါနှင့်။',
      ja: '麺が柔らかくなるまで、塩を加えないでください。',
      ko: '면이 부드러워질 때까지는 소금을 넣지 마세요.',
      'zh-Hans': '在面条变软之前，不要加入盐。',
      hi: 'जब तक नूडल्स नरम न हो जाएं, तब तक नमक न डालें।',
      id: 'Jangan tambahkan garam sampai mie tersebut menjadi lunak.',
      es: 'No agregue sal hasta que los fideos estén blandos.',
    },
    {
      none: 'Turn down the heat and wait for five minutes.',
      my: 'မီးကိုလျှော့ပြီး ငါးမိနစ်ခန့် စောင့်ပါ။',
      ja: '火を弱めて、5分待ってください。',
      ko: '불을 줄이고 5분 정도 기다리세요.',
      'zh-Hans': '调低火力，等待五分钟。',
      hi: 'आंच को कम करें, और पाँच मिनट तक इंतज़ार करें।',
      id: 'Turunkan suhu api, lalu tunggu selama lima menit.',
      es: 'Baja el calor y espera cinco minutos.',
    },
  ],
  ja: [
    {
      none: '玉ねぎは、薄く切ってください。',
      my: 'ကြက်သွန်နီကို ပါးပါးလှီးထားပါ။',
      en: 'Please cut the onions into thin slices.',
      ko: '양파는 얇게 썰어주세요.',
      'zh-Hans': '请将洋葱切成薄片。',
      hi: 'प्याज को पतले टुकड़ों में काट लें।',
      id: 'Hiris bawang bombai menjadi potongan-potongan tipis.',
      es: 'Corte las cebollas en tiras finas.',
    },
    {
      none: '火を弱くして、五分待ちます。',
      my: 'မီးကို လျှော့ပြီး ငါးမိနစ်ခန့် စောင့်ပါ။',
      en: 'Reduce the heat and wait for five minutes.',
      ko: '불을 약하게 하고 5분 정도 기다립니다.',
      'zh-Hans': '调小火候，等待五分钟。',
      hi: 'आंच को कम कर दें, और पाँच मिनट तक इंतज़ार करें।',
      id: 'Reduk suhunya, lalu tunggu selama lima menit.',
      es: 'Baje el fuego y espere cinco minutos.',
    },
    {
      none: '味見をしてから、火を止めてください。',
      my: 'အရသာကြည့်ပြီးနောက် မီးကို ပိတ်လိုက်ပါ။',
      en: 'After tasting it, please turn off the heat.',
      ko: '맛을 보고 난 후 불을 끄세요.',
      'zh-Hans': '尝一下之后，请关火。',
      hi: 'इसका स्वाद चखें, फिर आंच बंद कर दें।',
      id: 'Cicipi dulu, lalu matikan api.',
      es: 'Pruebe el sabor y luego apague el fuego.',
    },
  ],
}

const $ = (id) => document.getElementById(id)
const [go, spoken, target, main, source] = ['go', 'spoken', 'target', 'main', 'src'].map($)
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
/** Changes whenever the running sentence must stop. */
let round = 0
let next = 0

function show(line, to) {
  const isTranslated = to !== 'none' && line[to]
  main.className = 'main'
  main.lang = isTranslated ? to : spoken.value
  main.textContent = isTranslated ? line[to] : line.none
  source.lang = spoken.value
  source.textContent = isTranslated ? line.none : ''
}

async function play() {
  const mine = ++round
  while (mine === round) {
    const line = SENTENCES[spoken.value][next++ % 3]
    const words = line.none.match(spoken.value === 'ja' ? /.{1,3}/g : /\S+\s*/g)
    document.body.classList.add('speaking')
    main.className = 'main open'
    main.lang = spoken.value
    main.textContent = source.textContent = ''
    for (const word of words) {
      main.textContent += word
      await wait(190)
      if (mine !== round) return
    }
    document.body.classList.remove('speaking')
    await wait(450)
    if (mine !== round) return
    show(line, target.value)
    await wait(3200)
  }
}

function turn(on) {
  go.setAttribute('aria-pressed', on)
  go.textContent = on ? go.dataset.stop : go.dataset.start
  if (on) return play()
  round++
  document.body.classList.remove('speaking')
  show(SENTENCES[spoken.value][Math.max(0, next - 1) % 3], target.value)
}
const isOn = () => go.getAttribute('aria-pressed') === 'true'

function changed({ target: menu }) {
  // Nothing is translated into itself.
  for (const option of target.options)
    option.hidden = option.disabled = option.value === spoken.value
  if (target.value === spoken.value) target.value = spoken.value === 'en' ? 'my' : 'en'
  if (menu === spoken) next = 0
  if (isOn()) turn(true)
  else show(SENTENCES[spoken.value][Math.max(0, next - 1) % 3], target.value)
}
go.onclick = () => turn(!isOn())
spoken.onchange = target.onchange = changed
changed({ target: spoken })
$('controls').hidden = false
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) turn(true)
