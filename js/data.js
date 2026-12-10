/* SocialType — данные: раскладки, пальцы, уроки, слова, диалоги */
'use strict';

/* Клавиши описаны "физическими" id (символ на английской раскладке без Shift).
   Для каждой раскладки — что печатает клавиша без Shift и с Shift. */
const ROW_IDS = ['`1234567890-=', "qwertyuiop[]\\", "asdfghjkl;'", 'zxcvbnm,./'];

const LAYOUTS = {
  en: {
    name: 'English',
    norm: ['`1234567890-=', "qwertyuiop[]\\", "asdfghjkl;'", 'zxcvbnm,./'],
    shift: ['~!@#$%^&*()_+', 'QWERTYUIOP{}|', 'ASDFGHJKL:"', 'ZXCVBNM<>?'],
  },
  ru: {
    name: 'Русский',
    norm: ['ё1234567890-=', 'йцукенгшщзхъ\\', 'фывапролджэ', 'ячсмитьбю.'],
    shift: ['Ё!"№;%:?*()_+', 'ЙЦУКЕНГШЩЗХЪ/', 'ФЫВАПРОЛДЖЭ', 'ЯЧСМИТЬБЮ,'],
  },
  /* узбекский (латиница): раскладка QWERTY, oʻ и gʻ печатаются через апостроф — o' g' */
  uz: {
    name: 'Oʻzbekcha',
    norm: ['`1234567890-=', "qwertyuiop[]\\", "asdfghjkl;'", 'zxcvbnm,./'],
    shift: ['~!@#$%^&*()_+', 'QWERTYUIOP{}|', 'ASDFGHJKL:"', 'ZXCVBNM<>?'],
  },
};
/* короткие подписи для переключателя языка */
const LANG_CODES = { ru: 'RU', en: 'EN', uz: 'UZ' };

/* Пальцы: 0 л.мизинец 1 л.безымянный 2 л.средний 3 л.указательный
           4 п.указательный 5 п.средний 6 п.безымянный 7 п.мизинец 8 большой */
const FINGER_KEYS = ['`1qaz', '2wsx', '3edc', '45rtfgvb', '67yuhjnm', '8ik,', '9ol.', "0-=p[]\\;'/"];
const FINGER_NAMES = ['левый мизинец', 'левый безымянный', 'левый средний', 'левый указательный',
  'правый указательный', 'правый средний', 'правый безымянный', 'правый мизинец', 'большой палец'];
const HOME_KEYS = ['a', 's', 'd', 'f', 'j', 'k', 'l', ';', 'Space'];
const SPECIAL_FINGER = { Tab: 0, Caps: 0, ShiftL: 0, Backspace: 7, Enter: 7, ShiftR: 7, Space: 8 };

function fingerOf(id) {
  if (id in SPECIAL_FINGER) return SPECIAL_FINGER[id];
  return FINGER_KEYS.findIndex(s => s.includes(id));
}

/* Карта символ -> {id, shift} для раскладки */
function charMap(layout) {
  const L = LAYOUTS[layout], m = { ' ': { id: 'Space', shift: false }, '\n': { id: 'Enter', shift: false } };
  ROW_IDS.forEach((ids, r) => [...ids].forEach((id, i) => {
    const n = [...L.norm[r]][i], s = [...L.shift[r]][i];
    if (n && !(n in m)) m[n] = { id, shift: false };
    if (s && !(s in m)) m[s] = { id, shift: true };
  }));
  return m;
}
function keyChar(layout, id) {
  for (let r = 0; r < 4; r++) { const i = ROW_IDS[r].indexOf(id); if (i >= 0) return [...LAYOUTS[layout].norm[r]][i]; }
  return id;
}

/* ---------- Путь обучения ---------- */
/* keys — новые клавиши урока (id), kind — тип генератора упражнений */
const LEVELS = [
  { id: 'beginner', name: 'Beginner', ru: 'Новичок', note: 'Основной ряд: пальцы на месте, печать без взгляда на клавиатуру', lessons: [
    { id: 'b1', keys: 'fj', kind: 'keys' },
    { id: 'b2', keys: 'dk', kind: 'keys' },
    { id: 'b3', keys: 'sl', kind: 'keys' },
    { id: 'b4', keys: "a;", kind: 'keys' },
    { id: 'b5', keys: 'gh', kind: 'keys' },
    { id: 'b6', keys: '', kind: 'review', title: 'Повторение: основной ряд' },
  ] },
  { id: 'elementary', name: 'Elementary', ru: 'Базовый', note: 'Верхний ряд и первые настоящие слова', lessons: [
    { id: 'e1', keys: 'ei', kind: 'keys' },
    { id: 'e2', keys: 'ru', kind: 'keys' },
    { id: 'e3', keys: 'to', kind: 'keys' },
    { id: 'e4', keys: 'yw', kind: 'keys' },
    { id: 'e5', keys: 'qp', kind: 'keys' },
    { id: 'e6', keys: '', kind: 'review', title: 'Повторение: два ряда' },
  ] },
  { id: 'intermediate', name: 'Intermediate', ru: 'Средний', note: 'Нижний ряд, заглавные буквы и предложения', lessons: [
    { id: 'i1', keys: 'vm', kind: 'keys' },
    { id: 'i2', keys: 'c,', kind: 'keys' },
    { id: 'i3', keys: 'x.', kind: 'keys' },
    { id: 'i4', keys: 'bn', kind: 'keys' },
    { id: 'i5', keys: "z/[]'`", kind: 'keys' },
    { id: 'i6', keys: '', kind: 'caps', title: 'Shift и заглавные' },
    { id: 'i7', keys: '', kind: 'sentences', title: 'Первые предложения' },
  ] },
  { id: 'advanced', name: 'Advanced', ru: 'Продвинутый', note: 'Цифры, знаки и уверенная скорость', lessons: [
    { id: 'a1', keys: '1234567890', kind: 'numbers', title: 'Цифровой ряд' },
    { id: 'a2', keys: '', kind: 'symbols', title: 'Знаки препинания' },
    { id: 'a3', keys: '', kind: 'words', title: '200 частых слов' },
    { id: 'a4', keys: '', kind: 'sentences', title: 'Текст целиком', target: 25 },
    { id: 'a5', keys: '', kind: 'words', title: 'Рывок: 30 WPM', target: 30 },
  ] },
  { id: 'pro', name: 'Professional', ru: 'Профи', note: 'Скорость без ошибок — как у тех, кто печатает весь день', lessons: [
    { id: 'p1', keys: '', kind: 'sentences', title: 'Рывок: 40 WPM', target: 40 },
    { id: 'p2', keys: '', kind: 'symbols', title: 'Деловая переписка', target: 40 },
    { id: 'p3', keys: '', kind: 'words', title: 'Рывок: 50 WPM', target: 50 },
    { id: 'p4', keys: '', kind: 'sentences', title: 'Мастер: 60 WPM', target: 60 },
  ] },
];
const ALL_LESSONS = LEVELS.flatMap(l => l.lessons.map(x => ({ ...x, level: l.id })));

/* ---------- Слова ---------- */
const WORDS = {
  en: ('the be to of and a in that have it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us is was are has had said did made find here thing many where right still own life tell world same last long great old big high small home house hand part place case week point fact group number night water room mother area money story month lot book eye job word side kind head far black white girl boy ask need feel try leave call keep let begin seem help talk turn start show hear play run move live hold bring write sit stand lose pay meet learn change lead watch follow stop read grow open walk win offer love wait send buy fall reach kill rest food idea dark fast free hard sure real best true full late easy fish deal sea red blue gold glad dad kid salad flag gas hall jade lake ask desk shall flash alfa'
  ).split(' '),
  ru: ('и в не на я быть он с что а по это она этот к но они мы как из у который то за свой весь год от так о для ты же все тот мочь вы человек такой его сказать только или еще бы себя один как уже до время если сам когда другой вот говорить наш мой знать стать при чтобы дело жизнь кто первый очень два день её новый рука даже во раз где там под можно ну какой после их работа без самый потом надо хотеть ли слово идти большой должен место иметь ничто то сейчас тут лицо каждый друг нет теперь ни глаз тоже тогда видеть вопрос через да здесь дом да сторона думать сделать страна жить чем мир об последний случай голова более делать что-то смотреть ребенок просто конечно сила российский конец перед несколько вид система всегда работать между три пять дверь город хорошо привет пока спасибо завтра сегодня вечером утром скоро позже минута школа урок книга кофе чай вода музыка фильм игра телефон сообщение фото видео друзья вместе давай класс круто отлично понял ладно окей встреча адрес время мама папа брат сестра лето зима погода солнце дождь ехать писать читать учить быстро медленно правильно ошибка клавиатура палец текст').split(' '),
  uz: ("va bu u men sen biz siz ular bir ham bilan uchun emas bor yo'q edi deb kerak mumkin juda katta kichik yaxshi yangi kun yil vaqt odam ish uy suv non bola ona ota aka opa uka do'st shahar maktab kitob dars til so'z gap yo'l bozor do'kon pul ovqat choy olma gul daraxt tog' daryo osmon quyosh oy yer havo qor shamol issiq sovuq tez sekin ko'p oz hamma har nima kim qachon qayer qanday nega necha qaysi endi hozir bugun ertaga kecha keyin oldin doim hech faqat yana hali albatta balki chunki lekin ammo agar yoki keldi ketdi bordi ko'rdi aytdi qildi yozdi o'qidi bilaman boraman kelaman qilaman yozaman ishlayman biladi beradi oladi ism savol javob xona eshik deraza stol telefon barmoq qo'l ko'z bosh yurak hayot dunyo vatan xalq ilm bilim mehnat baxt oila mehmon sovg'a tushlik ertalab kechqurun hafta soat daqiqa rang oq qora qizil yashil ko'k sariq chiroyli aqlli tinch sog' baland past uzoq yaqin oson qiyin to'g'ri boshqa birinchi ikki uch to'rt besh olti yetti sakkiz o'n yuz ming salom rahmat xayr iltimos ha yo'q mashq tezlik xato harf qator ekran ota-ona ukam qizim o'g'il qiz yigit ayol erkak ustoz o'quvchi talaba shifokor haydovchi").split(' '),
};
const SENTENCES = {
  en: [
    'Practice a little every day and your fingers will remember the way.',
    'Keep your eyes on the screen and let your hands find the keys.',
    'Good typists are not fast at first, they are calm and accurate.',
    'The quick brown fox jumps over the lazy dog near the river bank.',
    'Rest your fingers on the home row before you start each new line.',
    'Small steps lead to big results when you never stop learning.',
    'A clear message sent quickly is better than a perfect one sent late.',
    'She opened the window, looked at the rain and made a cup of tea.',
    'We will meet at the station at six and then walk to the old park.',
    'Typing without looking feels strange at first, but it gets easy.',
    'Every key has its own finger, and every finger has its own home.',
    'Speed comes from rhythm, so try to keep an even and steady pace.',
    'Write short replies, check them once, and press send with confidence.',
    'Our team finished the project early and celebrated with pizza.',
    'Technology changes fast, yet the keyboard has stayed the same for years.',
  ],
  ru: [
    'Тренируйся понемногу каждый день, и пальцы сами запомнят путь.',
    'Смотри на экран, а не на клавиатуру, руки найдут клавиши сами.',
    'Хорошая скорость приходит после точности, а не наоборот.',
    'Съешь же ещё этих мягких французских булок, да выпей чаю.',
    'Перед каждой строкой положи пальцы на основной ряд клавиатуры.',
    'Маленькие шаги каждый день дают большой результат через месяц.',
    'Короткое ясное сообщение лучше длинного, отправленного поздно.',
    'Она открыла окно, посмотрела на дождь и заварила крепкий чай.',
    'Встретимся у метро в шесть, а потом пойдём гулять в парк.',
    'Сначала печатать вслепую непривычно, но скоро это станет легко.',
    'У каждой клавиши свой палец, а у каждого пальца своё место.',
    'Скорость рождается из ритма, поэтому держи ровный темп.',
    'Пиши коротко, проверь один раз и смело нажимай отправить.',
    'Наша команда закончила проект раньше срока и заказала пиццу.',
    'Технологии меняются быстро, а клавиатура остаётся прежней.',
  ],
  uz: [
    "Har kuni ozgina mashq qil, barmoqlaring yo'lni o'zi eslab qoladi.",
    "Klaviaturaga emas, ekranga qara, qo'llaring tugmalarni o'zi topadi.",
    "Yaxshi tezlik aniqlikdan keyin keladi, aksincha emas.",
    "Har bir qatordan oldin barmoqlaringni asosiy qatorga qo'y.",
    "Kichik qadamlar bir oydan keyin katta natija beradi.",
    "Qisqa va aniq xabar kech yuborilgan uzun xabardan yaxshiroq.",
    "U derazani ochdi, yomg'irga qaradi va achchiq choy damladi.",
    "Soat oltida metro yonida uchrashamiz, keyin bog'da sayr qilamiz.",
    "Ko'rmasdan yozish avval g'alati tuyuladi, lekin tez orada oson bo'ladi.",
    "Har bir tugmaning o'z barmog'i, har bir barmoqning o'z joyi bor.",
    "Tezlik ritmdan tug'iladi, shuning uchun bir xil sur'atni saqla.",
    "Qisqa yoz, bir marta tekshir va ishonch bilan yubor.",
    "Jamoamiz loyihani muddatidan oldin tugatdi va pitsa buyurtma qildi.",
    "Texnologiyalar tez o'zgaradi, klaviatura esa o'zgarmasdan qoladi.",
    "Toshkent, Samarqand va Buxoro qadimiy va go'zal shaharlardir.",
  ],
};

/* ---------- Чат-практика: сценарии переписки ---------- */
const CHATS = {
  ru: [
    { id: 'friend', name: 'Алина', color: '#ff7a59', status: 'в сети', steps: [
      ['them', 'Привет! Есть планы на вечер?'],
      ['me', 'Привет! Пока нет, после шести у меня всё свободно.'],
      ['them', 'Отлично, пойдём в кино? Там новый фильм вышел'],
      ['me', 'Давай, я только за. Во сколько встречаемся?'],
      ['them', 'В семь у входа в торговый центр 🙂'],
      ['me', 'Договорились, буду вовремя. До встречи!'],
    ] },
    { id: 'mom', name: 'Мама', color: '#e3567a', status: 'была недавно', steps: [
      ['them', 'Как дела? Ты уже дома?'],
      ['me', 'Да, мам, всё хорошо, не переживай.'],
      ['them', 'Купи хлеб по дороге домой, пожалуйста'],
      ['me', 'Хорошо, куплю. Что-нибудь ещё нужно?'],
      ['them', 'Молоко и яйца, если не трудно'],
      ['me', 'Конечно, через час буду дома.'],
    ] },
    { id: 'work', name: 'Команда проекта', color: '#3a7bfd', status: '5 участников', steps: [
      ['them', 'Коллеги, кто успеет проверить макет до обеда?'],
      ['me', 'Я посмотрю макет и напишу замечания до часа дня.'],
      ['them', 'Спасибо! Ещё нужен короткий отчёт для клиента'],
      ['me', 'Подготовлю отчёт сегодня и отправлю в общий чат.'],
      ['them', 'Супер, тогда созвон завтра в десять'],
      ['me', 'Принято, добавил созвон в календарь.'],
    ] },
    { id: 'shop', name: 'Магазин кроссовок', color: '#1aa38a', status: 'отвечает быстро', steps: [
      ['them', 'Здравствуйте! Чем можем помочь?'],
      ['me', 'Здравствуйте, есть эти кроссовки в сорок втором размере?'],
      ['them', 'Да, есть в белом и чёрном цвете'],
      ['me', 'Отлично, отложите, пожалуйста, белые до вечера.'],
      ['them', 'Готово, ждём вас до девяти'],
      ['me', 'Спасибо большое, заеду после работы.'],
    ] },
  ],
  en: [
    { id: 'friend', name: 'Alex', color: '#ff7a59', status: 'online', steps: [
      ['them', 'Hey! Are you free tonight?'],
      ['me', 'Hi! Yes, I am free after six.'],
      ['them', 'Nice, want to catch a movie? The new one is out'],
      ['me', 'Sure, sounds great. What time should we meet?'],
      ['them', 'Seven at the mall entrance 🙂'],
      ['me', 'Deal, I will be there on time. See you!'],
    ] },
    { id: 'work', name: 'Project team', color: '#3a7bfd', status: '5 members', steps: [
      ['them', 'Who can review the new design before lunch?'],
      ['me', 'I will check the design and send notes by one.'],
      ['them', 'Thanks! We also need a short report for the client'],
      ['me', 'I will prepare the report today and share it here.'],
      ['them', 'Great, then a quick call tomorrow at ten'],
      ['me', 'Got it, the call is in my calendar now.'],
    ] },
    { id: 'shop', name: 'Sneaker store', color: '#1aa38a', status: 'replies fast', steps: [
      ['them', 'Hello! How can we help you today?'],
      ['me', 'Hi, do you have these sneakers in size ten?'],
      ['them', 'Yes, in white and black'],
      ['me', 'Great, please hold the white pair until tonight.'],
      ['them', 'Done, we are open until nine'],
      ['me', 'Thank you so much, I will come after work.'],
    ] },
  ],
  uz: [
    { id: 'friend', name: "Dilnoza", color: '#ff7a59', status: "onlayn", steps: [
      ['them', "Salom! Bugun kechqurun bo'shmisan?"],
      ['me', "Salom! Ha, oltidan keyin bo'shman."],
      ['them', "Zo'r, kinoga boramizmi? Yangi film chiqibdi"],
      ['me', "Albatta, men roziman. Soat nechada uchrashamiz?"],
      ['them', "Yettida savdo markazi oldida 🙂"],
      ['me', "Kelishdik, o'z vaqtida boraman. Ko'rishguncha!"],
    ] },
    { id: 'mom', name: "Oyim", color: '#e3567a', status: "yaqinda tarmoqda edi", steps: [
      ['them', "Ishlaring qalay? Uydamisan?"],
      ['me', "Ha, oyi, hammasi yaxshi, xavotir olmang."],
      ['them', "Uyga kelayotganda non olib kel, iltimos"],
      ['me', "Xo'p, olaman. Yana nima kerak?"],
      ['them', "Sut va tuxum, qiyin bo'lmasa"],
      ['me', "Albatta, bir soatda uyda bo'laman."],
    ] },
    { id: 'work', name: "Loyiha jamoasi", color: '#3a7bfd', status: "5 ishtirokchi", steps: [
      ['them', "Hamkasblar, kim tushlikkacha maketni tekshira oladi?"],
      ['me', "Men maketni ko'rib, soat birgacha izoh yozaman."],
      ['them', "Rahmat! Mijoz uchun qisqa hisobot ham kerak"],
      ['me', "Hisobotni bugun tayyorlab, umumiy chatga yuboraman."],
      ['them', "Ajoyib, unda ertaga soat o'nda qo'ng'iroq"],
      ['me', "Qabul qilindi, qo'ng'iroqni kalendarga qo'shdim."],
    ] },
    { id: 'shop', name: "Krossovka do'koni", color: '#1aa38a', status: "tez javob beradi", steps: [
      ['them', "Assalomu alaykum! Qanday yordam bera olamiz?"],
      ['me', "Salom, bu krossovkalar qirq ikkinchi o'lchamda bormi?"],
      ['them', "Ha, oq va qora rangda bor"],
      ['me', "Zo'r, iltimos, oqini kechgacha olib qo'ying."],
      ['them', "Tayyor, soat to'qqizgacha kutamiz"],
      ['me', "Katta rahmat, ishdan keyin kelaman."],
    ] },
  ],
};

/* ---------- Случайный режим чата: фразы по длине ---------- */
const CHAT_POOL = {
  ru: {
    them: ['Привет! Как дела?', 'Ты где сейчас?', 'Что делаешь?', 'Скинь, пожалуйста, адрес', 'Во сколько встречаемся?', 'Ты видел новое видео?',
      'Поможешь с домашкой?', 'Как прошёл день?', 'Можешь позвонить?', 'Когда будешь дома?', 'Посмотрел мой файл?', 'Идём завтра в кино?',
      'Что купить в магазине?', 'Ответь, когда сможешь', 'У тебя есть минутка?', 'Какие планы на выходные?'],
    short: ['Ок, понял', 'Да, конечно!', 'Скоро буду', 'Спасибо!', 'Сейчас напишу', 'Через пять минут', 'Хорошо, давай', 'Всё отлично', 'Не могу, занят',
      'Уже еду', 'Супер!', 'Позже позвоню', 'Договорились', 'Всё ок, спасибо', 'Конечно помогу'],
    long: SENTENCES.ru.concat([
      'Привет! Сегодня не получится, давай перенесём встречу на завтрашний вечер.',
      'Я посмотрел файл, всё отлично, только поправь, пожалуйста, вторую страницу.',
      'Купи, пожалуйста, хлеб, молоко и что-нибудь к чаю, я буду дома через час.',
      'Спасибо за помощь! Без тебя я бы точно не успел закончить проект вовремя.']),
  },
  en: {
    them: ['Hey! How are you?', 'Where are you now?', 'What are you doing?', 'Can you send me the address?', 'What time do we meet?', 'Did you see the new video?',
      'Can you help me with homework?', 'How was your day?', 'Can you call me?', 'When will you be home?', 'Did you check my file?', 'Movie tomorrow?',
      'What should I buy at the store?', 'Reply when you can', 'Do you have a minute?', 'Any plans for the weekend?'],
    short: ['Ok, got it', 'Yes, sure!', 'On my way', 'Thanks a lot!', 'Will text you soon', 'In five minutes', 'Sounds good', 'All good here', 'Sorry, busy now',
      'Almost there', 'Great!', 'Call you later', 'Deal', 'Sure, no problem', 'Of course I will help'],
    long: SENTENCES.en.concat([
      'Hi! I cannot make it today, can we move our meeting to tomorrow evening?',
      'I checked the file and it looks great, just fix the second page please.',
      'Please buy some bread, milk and something sweet, I will be home in an hour.',
      'Thanks for your help! I would never finish the project on time without you.']),
  },
  uz: {
    them: ["Salom! Ishlar qalay?", "Hozir qayerdasan?", "Nima qilyapsan?", "Manzilni yuborib yubor", "Soat nechada uchrashamiz?", "Yangi videoni ko'rdingmi?", "Uy vazifasiga yordam berasanmi?", "Kuning qanday o'tdi?", "Qo'ng'iroq qila olasanmi?", "Uyga qachon kelasan?", "Faylimni ko'rdingmi?", "Ertaga kinoga boramizmi?", "Do'kondan nima olay?", "Bo'shaganingda javob yoz", "Bir daqiqang bormi?", "Dam olish kunlari rejang qanday?"],
    short: ["Xo'p, tushundim", "Ha, albatta!", "Hozir boraman", "Rahmat!", "Hozir yozaman", "Besh daqiqada", "Yaxshi, kelishdik", "Hammasi zo'r", "Hozir bandman", "Yo'ldaman", "Zo'r!", "Keyin qo'ng'iroq qilaman", "Kelishdik", "Hammasi joyida, rahmat", "Albatta yordam beraman"],
    long: SENTENCES.uz.concat(["Salom! Bugun ulgurmayman, uchrashuvni ertaga kechqurunga ko'chiramiz.", "Faylni ko'rdim, hammasi zo'r, faqat ikkinchi sahifani to'g'irlab qo'y.", "Iltimos, non, sut va choyga biror narsa olib kel, bir soatda uydaman.", "Yordaming uchun rahmat! Sensiz loyihani vaqtida tugatolmasdim."]),
  },
};
