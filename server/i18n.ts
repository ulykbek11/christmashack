import type { SupabaseClient } from "@supabase/supabase-js";
import { dateLocaleTag, normalizeLocale, type Locale } from "../shared/i18n.js";

export type { Locale };
export { normalizeLocale };

export async function resolveUserLocale(
  db: SupabaseClient,
  userId: string | null | undefined,
  fallbackLanguageCode?: string | null,
): Promise<Locale> {
  if (userId) {
    const { data } = await db.from("profiles").select("locale").eq("id", userId).maybeSingle();
    if (data?.locale) return normalizeLocale(data.locale as string);
  }
  return normalizeLocale(fallbackLanguageCode);
}

export async function resolveTelegramLocale(
  db: SupabaseClient,
  telegramUserId: number | string | null | undefined,
  fallbackLanguageCode?: string | null,
): Promise<Locale> {
  if (telegramUserId != null) {
    const { data: secret } = await db
      .from("profile_secrets")
      .select("user_id")
      .eq("telegram_id", String(telegramUserId))
      .maybeSingle();
    if (secret?.user_id) {
      return resolveUserLocale(db, secret.user_id as string, fallbackLanguageCode);
    }
  }
  return normalizeLocale(fallbackLanguageCode);
}

export function formatMoneyLocale(amount: number, locale: Locale): string {
  return `${new Intl.NumberFormat(dateLocaleTag(locale)).format(amount)} ₸`;
}

export const BOT_TEXT = {
  ru: {
    btnJoin: "Вступить в группу",
    btnJoinShort: "Вступить",
    btnOpenApp: "Открыть Тайного Санту",
    startTitle: "Тайный Санта на связи.",
    startBody: "Создайте группу, пригласите людей ссылкой и запустите жеребьёвку. Каждый увидит только своего получателя.",
    startCode: (code: string) => `Код приглашения: ${code}`,
    startDmHint: "После /start я смогу присылать личные уведомления.",
    helpText: [
      "В личке — кнопка открывает приложение.",
      "Команда /lang — сменить язык бота (ru / kk / en).",
      "В групповом чате:",
      "/santa — создать обмен (или /santa КОД, чтобы привязать уже созданную группу)",
      "/draw — жеребьёвка. Пары уйдут в личку, в чат не попадут.",
      "",
      "Исключения и дата жеребьёвки задаются в приложении или кнопками под /santa.",
    ].join("\n"),
    langPrompt: "Выберите язык бота и уведомлений:",
    langSaved: "Язык переключён на русский.",
    santaGroupOnly: "Добавьте бота в групповой чат и отправьте /santa там.",
    groupNotFound: (code: string) => `Группа с кодом ${code} не найдена.`,
    onlyOrgLink: "Привязать группу к чату может только её организатор.",
    chatBusy: (name: string, code: string) =>
      `В этом чате уже идёт набор в группу «${name}» (код ${code}). Сначала завершите её или используйте её.`,
    linkedOk: (name: string, code: string) =>
      `Группа «${name}» привязана к этому чату.\nКод: ${code}\n\nНажмите «Вступить», чтобы присоединиться, а для запуска напишите /draw.`,
    alreadyGathering: (name: string, code: string) =>
      `В этом чате уже идёт набор в группу «${name}».\nКод: ${code}\n\nНажмите «Вступить» ниже. Когда соберутся от 2 человек, организатор может написать /draw.`,
    createdTitle: (title: string) => `Санта · ${title}`,
    createdFallbackTitle: "Санта из чата",
    createdErr: "Не удалось создать группу. Проверьте подключение к Supabase.",
    createdMsg: (name: string, code: string) =>
      `Группа «${name}» создана.\nБюджет 10 000 ₸. Код: ${code}\n\nДата автожеребьёвки пока не выбрана (вручную). Выберите дату ниже или в приложении.\nНажмите «Вступить» (и запустите бота в личке через /start).`,
    createFail: "Не удалось создать обмен.",
    pickTomorrow: "Завтра 12:00",
    pick3Days: "Через 3 дня",
    pickManual: "Вручную",
    onlyOrgPick: "Дату жеребьёвки выбирает организатор.",
    pickUpdated: (label: string) => `Дата жеребьёвки обновлена: ${label}.`,
    pickTooLate: "Дата жеребьёвки не может быть позже даты вручения.",
    drawGroupOnly: "Команда /draw работает в групповом чате, где уже есть /santa.",
    startPrivateFirst: "Сначала откройте бота в личных сообщениях и нажмите /start.",
    noActiveGroup: "Нет активной группы для жеребьёвки. Отправьте /santa или /santa КОД.",
    onlyOrgDraw: "Жеребьёвку запускает организатор группы.",
    drawFail: "Жеребьёвка не запустилась.",
    needTwoMembers: (name: string, code: string) =>
      `В «${name}» пока меньше двух участников.\n\nПопросите друзей нажать «Вступить» ниже (или перешлите код ${code}), а затем снова отправьте /draw.`,
    elfReplyAck: "Эльф передал ответ. Кто спросил — останется тайной.",
    dmNewFromGiver: (group: string, snippet: string) =>
      `Тайный Санта написал вам в «${group}».\n\n«${snippet}»\n\nИмя по-прежнему скрыто. Откройте приложение.`,
    dmNewFromRecip: (name: string, group: string, snippet: string) => `${name} написал вам в «${group}».\n\n«${snippet}»`,
    dmBought: (group: string) =>
      `Ваш Тайный Санта в «${group}» отметил, что подарок уже куплен.\n\nИмя дарителя по-прежнему скрыто.`,
    dmShipped: (group: string, tracking: string | null) =>
      tracking
        ? `Ваш Тайный Санта в «${group}» отправил посылку.\nТрек-код / ссылка: ${tracking}\n\nИмя дарителя по-прежнему скрыто.`
        : `Ваш Тайный Санта в «${group}» отметил, что посылка уже отправлена.\n\nИмя дарителя по-прежнему скрыто.`,
    dmReceived: (name: string, group: string) => `${name} в «${group}» отметил, что подарок получен.`,
    dmJoinedSelf: (group: string) =>
      `Вы вступили в группу «${group}».\n\nЗаполните вишлист в приложении — так вашему Тайному Санте будет проще выбрать подарок.`,
    dmJoinedOrg: (actor: string, group: string, count: number | string) => `${actor} вступил(а) в «${group}». Участников: ${count}.`,
    dmDrawHeader: (group: string) => `Жеребьёвка в «${group}» состоялась.`,
    dmDrawTarget: (name: string) => `Вы дарите: ${name}`,
    dmDrawBudget: (budget: string) => `Бюджет: ${budget}`,
    dmDrawDate: (date: string) => `Вручение: ${date}`,
    dmDrawWants: "Хочет:",
    dmDrawAntis: "Не дарить:",
    dmDrawFooter: "Пары в общий чат не отправляются. Откройте приложение — там вишлист и анонимная переписка.",
    chatDrawDone: (group: string) =>
      `Жеребьёвка в «${group}» состоялась.\n\nКаждый получил своего получателя в личке с ботом. В этом чате пары не публикуются.\n\nЕсли бот не написал — откройте его и нажмите /start, затем зайдите в приложение.`,
    elfWhisperTitle: "Эльф-разведчик шепчет.",
    elfWhisperIntro: (group: string) => `Кто-то из группы «${group}» готовит сюрприз и просит узнать:`,
    elfWhisperFooter: "Ответьте на это сообщение. Эльф не скажет, кто спросил.",
    elfQuestionPrefix: (q: string) => `Вопрос через Эльфа: «${q}»`,
    elfAnswerPrefix: (a: string) => `Эльф передал ответ: ${a}`,
    cronDrawFailed: (group: string, reason: string) =>
      `Автожеребьёвка в «${group}» не запустилась: ${reason}\n\nОткройте приложение и проверьте состав или исключения.`,
    cronGift0d: "Сегодня день вручения подарков",
    cronGift1d: "Завтра вручение подарков",
    cronGift3d: "До вручения подарков три дня",
    cronReminder: (text: string, group: string) => `${text} в «${group}». Откройте Тайного Санту.`,
  },
  kk: {
    btnJoin: "Топқа қосылу",
    btnJoinShort: "Қосылу",
    btnOpenApp: "Құпия Аяз Атаны ашу",
    startTitle: "Құпия Аяз Ата байланыста.",
    startBody: "Топ құрыңыз, достарды сілтеме арқылы шақырып, жеребе өткізіңіз. Әркім тек өз алушысын көреді.",
    startCode: (code: string) => `Шақыру коды: ${code}`,
    startDmHint: "/start басқаннан кейін жеке хабарламалар жібере аламын.",
    helpText: [
      "Жеке чатта — батырма қосымшаны ашады.",
      "/lang командасы — бот тілін ауыстыру (ru / kk / en).",
      "Топтық чатта:",
      "/santa — ойын құру (немесе бар топты байлау үшін /santa КОД)",
      "/draw — жеребе. Жұптар жеке чатқа келеді, топқа шықпайды.",
      "",
      "Ерекшеліктер мен жеребе күні қосымшада немесе /santa батырмаларында таңдалады.",
    ].join("\n"),
    langPrompt: "Бот пен хабарлама тілін таңдаңыз:",
    langSaved: "Тіл қазақ тіліне ауыстырылды.",
    santaGroupOnly: "Ботты топтық чатқа қосып, /santa командасын сол жерде жіберіңіз.",
    groupNotFound: (code: string) => `${code} коды бар топ табылмады.`,
    onlyOrgLink: "Топты чатқа тек ұйымдастырушы байлай алады.",
    chatBusy: (name: string, code: string) =>
      `Бұл чатта «${name}» тобына жиналу жүріп жатыр (код ${code}). Алдымен соны аяқтаңыз.`,
    linkedOk: (name: string, code: string) =>
      `«${name}» тобы осы чатқа байланды.\nКод: ${code}\n\nҚосылу үшін «Қосылу» батырмасын басыңыз, жеребе үшін /draw жазыңыз.`,
    alreadyGathering: (name: string, code: string) =>
      `Бұл чатта «${name}» тобына жиналу жүріп жатыр.\nКод: ${code}\n\nТөмендегі «Қосылу» батырмасын басыңыз. 2 адам жиналғанда ұйымдастырушы /draw жаза алады.`,
    createdTitle: (title: string) => `Аяз Ата · ${title}`,
    createdFallbackTitle: "Чаттағы Аяз Ата",
    createdErr: "Топ құру сәтсіз аяқталды.",
    createdMsg: (name: string, code: string) =>
      `«${name}» тобы құрылды.\nБюджет 10 000 ₸. Код: ${code}\n\nАвтожеребе күні әлі таңдалмады (қолмен). Төменнен немесе қосымшадан күн таңдаңыз.\n«Қосылу» батырмасын басып, ботқа жекеде /start жіберіңіз.`,
    createFail: "Ойын құру мүмкін болмады.",
    pickTomorrow: "Ертең 12:00",
    pick3Days: "3 күннен кейін",
    pickManual: "Қолмен",
    onlyOrgPick: "Жеребе күнін тек ұйымдастырушы таңдайды.",
    pickUpdated: (label: string) => `Жеребе күні жаңартылды: ${label}.`,
    pickTooLate: "Жеребе күні сыйлық беру күнінен кейін болмауы керек.",
    drawGroupOnly: "/draw командасы /santa бар топтық чатта ғана жұмыс істейді.",
    startPrivateFirst: "Алдымен ботты жеке хабарламада ашып, /start басыңыз.",
    noActiveGroup: "Жеребеге дайын белсенді топ жоқ. /santa немесе /santa КОД жіберіңіз.",
    onlyOrgDraw: "Жеребені топ ұйымдастырушысы іске қосады.",
    drawFail: "Жеребе іске қосылмады.",
    needTwoMembers: (name: string, code: string) =>
      `«${name}» тобында әзірге екіден аз қатысушы.\n\nДостарыңыздан «Қосылу» батырмасын басуды сұраңыз (код ${code}), содан кейін қайта /draw жіберіңіз.`,
    elfReplyAck: "Эльф жауапты жеткізді. Сұраған адам құпия болып қалады.",
    dmNewFromGiver: (group: string, snippet: string) =>
      `Құпия Аяз Ата «${group}» тобында жазды.\n\n«${snippet}»\n\nЕсімі әлі де жасырын. Қосымшаны ашыңыз.`,
    dmNewFromRecip: (name: string, group: string, snippet: string) => `${name} «${group}» тобында жазды.\n\n«${snippet}»`,
    dmBought: (group: string) =>
      `«${group}» тобындағы Құпия Аяз Атаңыз сыйлық сатып алынғанын белгіледі.\n\nСыйлаушының есімі әлі жасырын.`,
    dmShipped: (group: string, tracking: string | null) =>
      tracking
        ? `«${group}» тобындағы Құпия Аяз Атаңыз сәлемдемені жіберді.\nТрек-код / сілтеме: ${tracking}\n\nСыйлаушының есімі әлі жасырын.`
        : `«${group}» тобындағы Құпия Аяз Атаңыз сәлемдемені жібергенін белгіледі.\n\nСыйлаушының есімі әлі жасырын.`,
    dmReceived: (name: string, group: string) => `${name} «${group}» тобында сыйлықты алғанын белгіледі.`,
    dmJoinedSelf: (group: string) =>
      `Сіз «${group}» тобына қосылдыңыз.\n\nҚосымшада қалаулар тізімін (вишлист) толтырыңыз — Аяз Атаңызға таңдау оңай болады.`,
    dmJoinedOrg: (actor: string, group: string, count: number | string) => `${actor} «${group}» тобына қосылды. Қатысушылар: ${count}.`,
    dmDrawHeader: (group: string) => `«${group}» тобында жеребе өтті.`,
    dmDrawTarget: (name: string) => `Сіз сыйлық бересіз: ${name}`,
    dmDrawBudget: (budget: string) => `Бюджет: ${budget}`,
    dmDrawDate: (date: string) => `Сыйлық беру күні: ${date}`,
    dmDrawWants: "Қалайды:",
    dmDrawAntis: "Сыйламау:",
    dmDrawFooter: "Жұптар ортақ чатқа жіберілмейді. Қосымшада вишлист пен анонимді чат бар.",
    chatDrawDone: (group: string) =>
      `«${group}» тобында жеребе өтті.\n\nӘр қатысушы өз алушысын боттың жеке чатынан алды. Осы чатқа жұптар жарияланбайды.\n\nБот жазбаса — оны ашып /start басыңыз да, қосымшаға кіріңіз.`,
    elfWhisperTitle: "Барлаушы Эльф сыбырлайды.",
    elfWhisperIntro: (group: string) => `«${group}» тобындағы біреу тосынсый дайындап, сұрап білгісі келеді:`,
    elfWhisperFooter: "Осы хабарламаға жауап беріңіз. Эльф кім сұрағанын айтпайды.",
    elfQuestionPrefix: (q: string) => `Эльф арқылы сұрақ: «${q}»`,
    elfAnswerPrefix: (a: string) => `Эльф жауап жеткізді: ${a}`,
    cronDrawFailed: (group: string, reason: string) =>
      `«${group}» тобындағы автожеребе іске қосылмады: ${reason}\n\nҚосымшаны ашып, қатысушылар мен ерекшеліктерді тексеріңіз.`,
    cronGift0d: "Бүгін сыйлық тапсыру күні",
    cronGift1d: "Ертең сыйлық тапсыру күні",
    cronGift3d: "Сыйлық тапсыруға үш күн қалды",
    cronReminder: (text: string, group: string) => `${text}: «${group}». Құпия Аяз Атаны ашыңыз.`,
  },
  en: {
    btnJoin: "Join group",
    btnJoinShort: "Join",
    btnOpenApp: "Open Secret Santa",
    startTitle: "Secret Santa is ready.",
    startBody: "Create a group, invite friends with a link, and run the draw. Everyone sees only their own recipient.",
    startCode: (code: string) => `Invite code: ${code}`,
    startDmHint: "After /start I can send you private updates.",
    helpText: [
      "In private chat — the button opens the Mini App.",
      "Use /lang to switch bot language (ru / kk / en).",
      "In a group chat:",
      "/santa — create an exchange (or /santa CODE to link an existing group)",
      "/draw — run the draw. Pairs go to DMs, never to the group chat.",
      "",
      "Exclusions and draw date can be set in the app or with buttons under /santa.",
    ].join("\n"),
    langPrompt: "Choose bot & notification language:",
    langSaved: "Language switched to English.",
    santaGroupOnly: "Add the bot to a group chat and send /santa there.",
    groupNotFound: (code: string) => `Group with code ${code} was not found.`,
    onlyOrgLink: "Only the group organizer can link it to this chat.",
    chatBusy: (name: string, code: string) =>
      `This chat already has an active group «${name}» (code ${code}). Finish it before creating another.`,
    linkedOk: (name: string, code: string) =>
      `Group «${name}» is linked to this chat.\nCode: ${code}\n\nTap «Join» to participate, or send /draw when ready.`,
    alreadyGathering: (name: string, code: string) =>
      `Group «${name}» is already gathering here.\nCode: ${code}\n\nTap «Join» below. Once 2+ people join, the organizer can run /draw.`,
    createdTitle: (title: string) => `Santa · ${title}`,
    createdFallbackTitle: "Chat Secret Santa",
    createdErr: "Could not create the group. Please check Supabase configuration.",
    createdMsg: (name: string, code: string) =>
      `Group «${name}» created.\nBudget 10,000 ₸. Code: ${code}\n\nAuto-draw date is not set yet (manual). Pick a schedule below or in the app.\nTap «Join» (and press /start in bot DMs).`,
    createFail: "Could not create exchange.",
    pickTomorrow: "Tomorrow 12:00",
    pick3Days: "In 3 days",
    pickManual: "Manual",
    onlyOrgPick: "Only the organizer can choose the draw date.",
    pickUpdated: (label: string) => `Draw schedule updated: ${label}.`,
    pickTooLate: "Draw date cannot be after gift exchange date.",
    drawGroupOnly: "/draw works in a group chat that has /santa.",
    startPrivateFirst: "Open the bot in private chat and tap /start first.",
    noActiveGroup: "No active gathering group here. Send /santa or /santa CODE.",
    onlyOrgDraw: "Only the group organizer can start the draw.",
    drawFail: "Draw could not start.",
    needTwoMembers: (name: string, code: string) =>
      `«${name}» has fewer than two participants.\n\nAsk friends to tap «Join» below (or share code ${code}), then send /draw again.`,
    elfReplyAck: "The Elf delivered your reply. The sender stays anonymous.",
    dmNewFromGiver: (group: string, snippet: string) =>
      `Your Secret Santa wrote in «${group}».\n\n«${snippet}»\n\nTheir identity stays hidden. Open the app.`,
    dmNewFromRecip: (name: string, group: string, snippet: string) => `${name} wrote to you in «${group}».\n\n«${snippet}»`,
    dmBought: (group: string) =>
      `Your Secret Santa in «${group}» marked your gift as bought.\n\nTheir name remains hidden.`,
    dmShipped: (group: string, tracking: string | null) =>
      tracking
        ? `Your Secret Santa in «${group}» shipped your gift.\nTracking code / link: ${tracking}\n\nTheir identity remains hidden.`
        : `Your Secret Santa in «${group}» marked your gift as shipped.\n\nTheir identity remains hidden.`,
    dmReceived: (name: string, group: string) => `${name} in «${group}» marked the gift as received.`,
    dmJoinedSelf: (group: string) =>
      `You joined «${group}».\n\nFill out your wishlist in the app so your Secret Santa knows what you'd love.`,
    dmJoinedOrg: (actor: string, group: string, count: number | string) => `${actor} joined «${group}». Members: ${count}.`,
    dmDrawHeader: (group: string) => `The draw in «${group}» is complete.`,
    dmDrawTarget: (name: string) => `You are gifting: ${name}`,
    dmDrawBudget: (budget: string) => `Budget: ${budget}`,
    dmDrawDate: (date: string) => `Gift exchange: ${date}`,
    dmDrawWants: "Wishes:",
    dmDrawAntis: "Do not gift:",
    dmDrawFooter: "Pairs are never posted to the group chat. Open the app for wishlist and anonymous chat.",
    chatDrawDone: (group: string) =>
      `The draw in «${group}» is complete.\n\nEveryone received their match in private messages. Pairs are not posted in this chat.\n\nIf the bot hasn't messaged you, open it and tap /start, then open the app.`,
    elfWhisperTitle: "Scout Elf whispers.",
    elfWhisperIntro: (group: string) => `Someone in «${group}» is preparing a surprise and wants to ask:`,
    elfWhisperFooter: "Reply to this message. The Elf will never reveal who asked.",
    elfQuestionPrefix: (q: string) => `Question via Elf: «${q}»`,
    elfAnswerPrefix: (a: string) => `Elf delivered reply: ${a}`,
    cronDrawFailed: (group: string, reason: string) =>
      `Auto-draw in «${group}» failed: ${reason}\n\nOpen the app to check members and exclusions.`,
    cronGift0d: "Today is gift exchange day",
    cronGift1d: "Tomorrow is gift exchange day",
    cronGift3d: "Three days left until gift exchange",
    cronReminder: (text: string, group: string) => `${text} in «${group}». Open Secret Santa.`,
  },
} as const;
