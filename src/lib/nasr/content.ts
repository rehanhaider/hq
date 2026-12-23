import type { DuaKey, DuaText, NasrContent, NasrContentItemKey } from "./schemas";

type Guide = {
  title: string
  window: string
  summary: string
  closingNote?: string
  /** Heads the guide items marked optional, which do not count toward the day. */
  optional?: { title: string; summary: string }
}

export const NASR_GUIDES: Record<NasrContentItemKey, Guide> = {
  morning_adhkar: {
    title: 'Morning adhkar',
    window: 'Suggested time · After Fajr',
    summary: 'Use the morning wording when asking for the good of this day.',
  },
  evening_adhkar: {
    title: 'Evening adhkar',
    window: 'Suggested time · After Maghrib',
    summary: 'Use the evening wording when asking for the good of this night.',
  },
  night_ayat: {
    title: 'Night recitation',
    window: 'At bedtime.',
    summary: 'Tick each recitation as you finish it. The three suras count as complete once all three are ticked.',
  },
  ruqyah: {
    title: 'Self-ruqyah',
    window: 'Once daily, roughly ten minutes.',
    summary: 'Cup your hands, recite into your palms, blow lightly, then wipe your head, face, chest and what you can reach. Repeat the wipe three times.',
    optional: {
      title: 'Optional passages for sihr',
      summary: 'Passages on Moses and Pharaoh’s magicians, recited for sihr-specific ruqyah. This is scholarly practice based on their meaning, not a transmitted prescription. Ticking them does not count toward the day.',
    },
    closingNote: 'If a marked reaction repeats, record it in Observations with the date and time; no reaction is also useful information.',
  },
  daily_duas: {
    title: 'Daily duas',
    window: 'Any time of day.',
    summary: 'Duas with no set time. Say each at a time that suits you.',
  },
  istighfar: {
    title: 'Istighfar',
    window: 'Across the day.',
    summary: 'Use the counter rather than estimating. The daily target defaults to 100.',
  },
}

const kursi = {
  title: 'Ayat al-Kursi — Al-Baqarah 2:255',
  arabic: 'اللَّهُ لَا إِلَٰهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ ۚ لَا تَأْخُذُهُ سِنَةٌ وَلَا نَوْمٌ ۚ لَّهُ مَا فِي السَّمَاوَاتِ وَمَا فِي الْأَرْضِ ۗ مَن ذَا الَّذِي يَشْفَعُ عِندَهُ إِلَّا بِإِذْنِهِ ۚ يَعْلَمُ مَا بَيْنَ أَيْدِيهِمْ وَمَا خَلْفَهُمْ ۖ وَلَا يُحِيطُونَ بِشَيْءٍ مِّنْ عِلْمِهِ إِلَّا بِمَا شَاءَ ۚ وَسِعَ كُرْسِيُّهُ السَّمَاوَاتِ وَالْأَرْضَ ۖ وَلَا يَئُودُهُ حِفْظُهُمَا ۚ وَهُوَ الْعَلِيُّ الْعَظِيمُ',
  transliteration: "Allahu la ilaha illa Huwal-Hayyul-Qayyum. La ta'khudhuhu sinatun wa la nawm. Lahu ma fis-samawati wa ma fil-ard. Man dhal-ladhi yashfa'u 'indahu illa bi idhnih. Ya'lamu ma bayna aydihim wa ma khalfahum, wa la yuhituna bi shay'in min 'ilmihi illa bima sha'. Wasi'a kursiyyuhus-samawati wal-ard, wa la ya'uduhu hifzuhuma, wa Huwal-'Aliyyul-'Azim.",
  meaning: 'Allah — there is no god but He, the Ever-Living, the Sustainer of all. Neither drowsiness nor sleep overtakes Him. To Him belongs whatever is in the heavens and the earth. Who can intercede with Him except by His permission? He knows what lies before them and behind them, and they grasp nothing of His knowledge except what He wills. His Throne extends over the heavens and the earth, and preserving them does not weary Him. He is the Most High, the Magnificent.',
}

const suras = [
  {
    slug: 'ikhlas', title: 'Al-Ikhlas (112)',
    arabic: 'قُلْ هُوَ اللَّهُ أَحَدٌ ۝ اللَّهُ الصَّمَدُ ۝ لَمْ يَلِدْ وَلَمْ يُولَدْ ۝ وَلَمْ يَكُن لَّهُ كُفُوًا أَحَدٌ',
    transliteration: 'Qul Huwallahu Ahad. Allahus-Samad. Lam yalid wa lam yulad. Wa lam yakun lahu kufuwan ahad.',
    meaning: 'Say: He is Allah, One. Allah, the Eternal Refuge. He does not beget, nor was He begotten. And there is none comparable to Him.',
  },
  {
    slug: 'falaq', title: 'Al-Falaq (113)',
    arabic: 'قُلْ أَعُوذُ بِرَبِّ الْفَلَقِ ۝ مِن شَرِّ مَا خَلَقَ ۝ وَمِن شَرِّ غَاسِقٍ إِذَا وَقَبَ ۝ وَمِن شَرِّ النَّفَّاثَاتِ فِي الْعُقَدِ ۝ وَمِن شَرِّ حَاسِدٍ إِذَا حَسَدَ',
    transliteration: "Qul a'udhu bi Rabbil-falaq. Min sharri ma khalaq. Wa min sharri ghasiqin idha waqab. Wa min sharrin-naffathati fil-'uqad. Wa min sharri hasidin idha hasad.",
    meaning: 'Say: I seek refuge in the Lord of daybreak, from the evil of what He created, from darkness when it settles, from those who blow on knots, and from an envier when he envies.',
  },
  {
    slug: 'nas', title: 'An-Nas (114)',
    arabic: 'قُلْ أَعُوذُ بِرَبِّ النَّاسِ ۝ مَلِكِ النَّاسِ ۝ إِلَٰهِ النَّاسِ ۝ مِن شَرِّ الْوَسْوَاسِ الْخَنَّاسِ ۝ الَّذِي يُوَسْوِسُ فِي صُدُورِ النَّاسِ ۝ مِنَ الْجِنَّةِ وَالنَّاسِ',
    transliteration: "Qul a'udhu bi Rabbin-nas. Malikin-nas. Ilahin-nas. Min sharril-waswasil-khannas. Alladhi yuwaswisu fi sudurin-nas. Minal-jinnati wan-nas.",
    meaning: 'Say: I seek refuge in the Lord of mankind, the Sovereign of mankind, the God of mankind, from the retreating whisperer who whispers into hearts — from among jinn and people.',
  },
]

const baqarahEnding = {
  title: 'The last two verses of Al-Baqarah — 2:285–286',
  arabic: 'آمَنَ الرَّسُولُ بِمَا أُنزِلَ إِلَيْهِ مِن رَّبِّهِ وَالْمُؤْمِنُونَ ۚ كُلٌّ آمَنَ بِاللَّهِ وَمَلَائِكَتِهِ وَكُتُبِهِ وَرُسُلِهِ لَا نُفَرِّقُ بَيْنَ أَحَدٍ مِّن رُّسُلِهِ ۚ وَقَالُوا سَمِعْنَا وَأَطَعْنَا ۖ غُفْرَانَكَ رَبَّنَا وَإِلَيْكَ الْمَصِيرُ\n\nلَا يُكَلِّفُ اللَّهُ نَفْسًا إِلَّا وُسْعَهَا ۚ لَهَا مَا كَسَبَتْ وَعَلَيْهَا مَا اكْتَسَبَتْ ۗ رَبَّنَا لَا تُؤَاخِذْنَا إِن نَّسِينَا أَوْ أَخْطَأْنَا ۚ رَبَّنَا وَلَا تَحْمِلْ عَلَيْنَا إِصْرًا كَمَا حَمَلْتَهُ عَلَى الَّذِينَ مِن قَبْلِنَا ۚ رَبَّنَا وَلَا تُحَمِّلْنَا مَا لَا طَاقَةَ لَنَا بِهِ ۖ وَاعْفُ عَنَّا وَاغْفِرْ لَنَا وَارْحَمْنَا ۚ أَنتَ مَوْلَانَا فَانصُرْنَا عَلَى الْقَوْمِ الْكَافِرِينَ',
  transliteration: "Amanar-Rasulu bima unzila ilayhi mir-Rabbihi wal-mu'minun. Kullun amana billahi wa mala'ikatihi wa kutubihi wa rusulih. La nufarriqu bayna ahadim-mir-rusulih. Wa qalu sami'na wa ata'na, ghufranaka Rabbana wa ilaykal-masir.\n\nLa yukallifullahu nafsan illa wus'aha. Laha ma kasabat wa 'alayha maktasabat. Rabbana la tu'akhidhna in nasina aw akhta'na. Rabbana wa la tahmil 'alayna isran kama hamaltahu 'alal-ladhina min qablina. Rabbana wa la tuhammilna ma la taqata lana bih. Wa'fu 'anna, waghfir lana, warhamna. Anta Mawlana fansurna 'alal-qawmil-kafirin.",
  meaning: 'The Messenger and the believers believe in what was revealed from their Lord. They hear and obey and ask His forgiveness. Allah does not burden a soul beyond its capacity; the verses close with prayers for pardon, forgiveness, mercy and help.',
}

export const prayers = [
  { key: 'fajr', label: 'Fajr' },
  { key: 'dhuhr', label: 'Dhuhr' },
  { key: 'asr', label: 'Asr' },
  { key: 'maghrib', label: 'Maghrib' },
  { key: 'isha', label: 'Isha' },
] as const

export type Reading = DuaText & { id: string }

function countedPraise(reference: string): Reading[] {
  return [
    { id: 'tasbih', title: 'SubhanAllah', repetitions: '33 times', arabic: 'سُبْحَانَ اللَّهِ', meaning: 'Glory be to Allah.' },
    { id: 'tahmid', title: 'Alhamdulillah', repetitions: '33 times', arabic: 'الْحَمْدُ لِلَّهِ', meaning: 'All praise belongs to Allah.' },
    { id: 'takbir', title: 'Allahu Akbar', repetitions: '34 times', arabic: 'اللَّهُ أَكْبَرُ', meaning: 'Allah is the Greatest.' },
  ].map(item => ({ ...item, reference, grade: 'sahih', transliteration: item.title, note: null }))
}

export const wakingDuas: Reading[] = [
  {
    id: 'waking-praise', title: 'Praise on waking', repetitions: 'No set count',
    arabic: 'الْحَمْدُ لِلَّهِ الَّذِي أَحْيَانَا بَعْدَ مَا أَمَاتَنَا وَإِلَيْهِ النُّشُورُ',
    transliteration: "Alhamdulillahil-ladhi ahyana ba‘da ma amatana wa ilayhin-nushur.",
    meaning: 'All praise belongs to Allah, who brought us to life after causing us to die. To Him we will be raised.',
    reference: 'Sahih al-Bukhari 6324.', grade: 'sahih', note: null,
  },
]

export const afterPrayerDuas: Reading[] = [
  {
    id: 'istighfar', title: 'Seek forgiveness', repetitions: 'Three times', arabic: 'أَسْتَغْفِرُ اللَّهَ',
    transliteration: 'Astaghfirullah.', meaning: 'I seek forgiveness from Allah.',
    reference: 'Sahih Muslim 591.', grade: 'sahih', note: null,
  },
  {
    id: 'salam', title: 'Peace', repetitions: 'No set count',
    arabic: 'اللَّهُمَّ أَنْتَ السَّلَامُ وَمِنْكَ السَّلَامُ تَبَارَكْتَ ذَا الْجَلَالِ وَالْإِكْرَامِ',
    transliteration: 'Allahumma antas-salamu wa minkas-salam, tabarakta dhal-jalali wal-ikram.',
    meaning: 'O Allah, You are Peace, and peace comes from You. Blessed are You, Lord of majesty and honour.',
    reference: 'Sahih Muslim 591.', grade: 'sahih', note: null,
  },
  ...countedPraise('Sahih Muslim 596a.'),
  { id: 'kursi', ...kursi, repetitions: 'No set count', reference: 'Abu Umamah — an-Nasa’i, as-Sunan al-Kubra 9928.', grade: 'sahih', note: null },
]

export const beforeSleepDuas: Reading[] = [
  ...countedPraise('Sahih Muslim 2727a.').map(item => ({ ...item, id: 'sleep-' + item.id })),
  {
    id: 'sleep-dua', title: 'Dua before sleep', repetitions: 'No set count',
    arabic: 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
    transliteration: 'Bismika Allahumma amutu wa ahya.',
    meaning: 'In Your name, O Allah, I die and I live.',
    reference: 'Sahih al-Bukhari 6324.', grade: 'sahih', note: null,
  },
]

export function postPrayerItems(prayer: (typeof prayers)[number]['key']): Reading[] {
  return afterPrayerDuas.map(item => ({ ...item, id: `after-${prayer}-${item.id}` }))
}

// Individual ticks with no corresponding prayer status or whole-day flag.
export const nightSuraIds = suras.map(({ slug }) => `night-sura-${slug}`)
export const readingIds = [
  ...wakingDuas,
  ...prayers.flatMap(({ key }) => postPrayerItems(key)),
  ...beforeSleepDuas,
].map(item => item.id).concat(nightSuraIds)

const joined = '2026-12-23'

// Keep the original IDs when changing order. Settings and prayer logs refer to them.
function forGuide(key: 'morning_adhkar' | 'evening_adhkar'): NasrContent[] {
  const morning = key === 'morning_adhkar'
  const opening = morning ? 'أَصْبَحْنَا وَأَصْبَحَ' : 'أَمْسَيْنَا وَأَمْسَى'
  const period = morning ? 'هَذَا الْيَوْمِ' : 'هَذِهِ اللَّيْلَةِ'
  const after = morning ? 'بَعْدَهُ' : 'بَعْدَهَا'
  const time = morning ? 'hadhal-yawmi' : 'hadhihil-laylati'
  const following = morning ? 'ba‘dahu' : 'ba‘daha'
  const items: Omit<NasrContent, 'item_key'>[] = [
    ...suras.map(({ slug: _slug, ...sura }, index) => ({
      ...sura, id: key + '-' + (index + 2), repetitions: 'Three times',
      reference: 'Abdullah ibn Khubayb — Abu Dawud 5082, at-Tirmidhi 3575.',
      grade: 'sahih' as const, sort_order: (index + 1) * 10, note: null,
    })),
    {
      id: key + '-6', title: 'Protection from harm', repetitions: 'Three times', sort_order: 40, grade: 'sahih', reference: 'Uthman ibn Affan — Abu Dawud 5088; at-Tirmidhi 3388; Ibn Majah 3869; al-Bukhari, al-Adab al-Mufrad 660.',
      arabic: 'بِسْمِ اللَّهِ الَّذِي لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ فِي الْأَرْضِ وَلَا فِي السَّمَاءِ وَهُوَ السَّمِيعُ الْعَلِيمُ',
      transliteration: "Bismillahil-ladhi la yadurru ma'asmihi shay'un fil-ardi wa la fis-sama'i wa Huwas-Sami'ul-'Alim.", meaning: 'In the name of Allah, with whose name nothing on earth or in heaven can cause harm — and He is the All-Hearing, the All-Knowing.', note: null,
    },
    {
      id: key + '-5', title: 'Sayyid al-Istighfar', repetitions: 'No set count', sort_order: 50, grade: 'sahih', reference: 'Shaddad ibn Aws — Sahih al-Bukhari 6306, 6323.',
      arabic: 'اللَّهُمَّ أَنْتَ رَبِّي لَا إِلَهَ إِلَّا أَنْتَ، خَلَقْتَنِي وَأَنَا عَبْدُكَ، وَأَنَا عَلَى عَهْدِكَ وَوَعْدِكَ مَا اسْتَطَعْتُ، أَعُوذُ بِكَ مِنْ شَرِّ مَا صَنَعْتُ، أَبُوءُ لَكَ بِنِعْمَتِكَ عَلَيَّ، وَأَبُوءُ لَكَ بِذَنْبِي فَاغْفِرْ لِي فَإِنَّهُ لَا يَغْفِرُ الذُّنُوبَ إِلَّا أَنْتَ',
      transliteration: "Allahumma anta Rabbi la ilaha illa anta, khalaqtani wa ana 'abduka, wa ana 'ala 'ahdika wa wa'dika mastata'tu, a'udhu bika min sharri ma sana'tu, abu'u laka bi ni'matika 'alayya, wa abu'u laka bi dhanbi faghfir li fa innahu la yaghfirudh-dhunuba illa anta.",
      meaning: 'O Allah, You are my Lord; there is no god but You. You created me and I am Your servant. I hold to Your covenant as far as I am able. I seek refuge from the evil I have done, acknowledge Your favour and my sin, and ask Your forgiveness.', note: null,
    },
    {
      id: key + '-9', title: 'Pardon and wellbeing', repetitions: 'No set count',
      sort_order: 60, grade: 'sahih', reference: 'Ibn Umar — Abu Dawud 5074.',
      arabic: 'اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَافِيَةَ فِي الدُّنْيَا وَالْآخِرَةِ، اللَّهُمَّ إِنِّي أَسْأَلُكَ الْعَفْوَ وَالْعَافِيَةَ فِي دِينِي وَدُنْيَايَ وَأَهْلِي وَمَالِي، اللَّهُمَّ اسْتُرْ عَوْرَاتِي وَآمِنْ رَوْعَاتِي، اللَّهُمَّ احْفَظْنِي مِنْ بَيْنِ يَدَيَّ وَمِنْ خَلْفِي وَعَنْ يَمِينِي وَعَنْ شِمَالِي وَمِنْ فَوْقِي، وَأَعُوذُ بِعَظَمَتِكَ أَنْ أُغْتَالَ مِنْ تَحْتِي',
      transliteration: "Allahumma inni as’alukal-‘afiyata fid-dunya wal-akhirah. Allahumma inni as’alukal-‘afwa wal-‘afiyata fi dini wa dunyaya wa ahli wa mali. Allahummastur ‘awrati wa amin raw‘ati. Allahummahfazni min bayni yadayya wa min khalfi wa ‘an yamini wa ‘an shimali wa min fawqi, wa a‘udhu bi‘azamatika an ughtala min tahti.",
      meaning: 'O Allah, I ask You for wellbeing in this world and the next. I ask You for pardon and wellbeing in my faith, worldly affairs, family and wealth. Conceal my faults and calm my fears. Protect me from the front, behind, right, left and above. I seek refuge in Your greatness from being taken unaware from below.', note: null,
    },
    {
      id: key + '-dominion', since: joined, sort_order: 70,
      title: morning ? 'The good of this day' : 'The good of this night',
      repetitions: 'No set count', grade: 'sahih',
      reference: 'Ibn Masud — Sahih Muslim 2723b. Both versions in Hisn al-Muslim 77.',
      arabic: `${opening} الْمُلْكُ لِلَّهِ وَالْحَمْدُ لِلَّهِ، لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ، رَبِّ أَسْأَلُكَ خَيْرَ مَا فِي ${period} وَخَيْرَ مَا ${after}، وَأَعُوذُ بِكَ مِنْ شَرِّ مَا فِي ${period} وَشَرِّ مَا ${after}، رَبِّ أَعُوذُ بِكَ مِنَ الْكَسَلِ وَسُوءِ الْكِبَرِ، رَبِّ أَعُوذُ بِكَ مِنْ عَذَابٍ فِي النَّارِ وَعَذَابٍ فِي الْقَبْرِ`,
      transliteration: `${morning ? 'Asbahna wa asbahal' : 'Amsayna wa amsal'}-mulku lillah, walhamdu lillah. La ilaha illallahu wahdahu la sharika lah, lahul-mulku wa lahul-hamd, wa huwa ‘ala kulli shay’in qadir. Rabbi as’aluka khayra ma fi ${time} wa khayra ma ${following}, wa a‘udhu bika min sharri ma fi ${time} wa sharri ma ${following}. Rabbi a‘udhu bika minal-kasali wa su’il-kibar. Rabbi a‘udhu bika min ‘adhabin fin-nari wa ‘adhabin fil-qabr.`,
      meaning: `We have entered the ${morning ? 'morning' : 'evening'}. All dominion and praise belong to Allah. He alone deserves worship, without partner. His is the dominion and the praise, and He has power over all things. My Lord, I ask You for the good of this ${morning ? 'day' : 'night'} and what follows it. I seek refuge in You from its evil and the evil that follows it, from laziness and the hardships of old age, and from punishment in the Fire and the grave.`,
      note: null,
    },
    {
      id: key + '-paired-tasbih', since: joined, sort_order: 80, title: 'Tasbih',
      repetitions: '100 times · personal target', grade: 'sahih',
      arabic: 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ،\nسُبْحَانَ اللَّهِ الْعَظِيمِ',
      transliteration: 'SubhanAllahi wa bihamdihi, SubhanAllahil-Azim.',
      meaning: 'Glory and praise be to Allah. Glory be to Allah, the Magnificent.',
      reference: 'Abu Hurayra — Sahih al-Bukhari 7563.',
      note: 'Bukhari records both phrases together. Sahih Muslim 2692 gives 100 repetitions each morning and evening for the first phrase alone.',
    },
  ]
  return items.map(item => ({ ...item, item_key: key }))
}

const nightSuras = suras.map(({ slug, ...sura }, index) => ({ ...sura, id: `night-sura-${slug}`, item_key: 'night_ayat' as const, repetitions: 'Three times', reference: 'Aisha — Sahih al-Bukhari 5017.', grade: 'sahih' as const, sort_order: 30 + index, note: index === 0 ? 'Cup the hands, blow lightly, recite all three suras, then wipe over the head, face and front of the body. Repeat the complete practice three times.' : null }))

/**
 * The guides as HQ ships them. Settings can change the morning, evening and
 * daily duas, so what a page or a write uses is NasrStore.content(). An item
 * added to a practice people already log needs `since`, or the days completed
 * before it would need it too.
 */
export const NASR_CONTENT: readonly NasrContent[] = [
  ...forGuide('morning_adhkar'),
  ...forGuide('evening_adhkar'),
  { id: 'night-kursi', item_key: 'night_ayat', ...kursi, repetitions: 'Three times · personal target', reference: 'Abu Hurayra — Sahih al-Bukhari 2311.', grade: 'sahih', sort_order: 10, note: 'The hadith describes reciting this verse at bedtime and gives no repetition count.' },
  { id: 'night-baqarah', item_key: 'night_ayat', ...baqarahEnding, repetitions: 'No set count', reference: 'Abu Mas’ud al-Ansari — Sahih al-Bukhari 5009.', grade: 'sahih', sort_order: 20, note: 'Whoever recites these two verses at night, they will suffice him.' },
  ...nightSuras,
  {
    id: 'ruqyah-fatiha', item_key: 'ruqyah', title: 'Al-Fatiha (1:1–7)', repetitions: 'Once, unhurried', reference: "Abu Sa'id al-Khudri — Sahih al-Bukhari 5736.", grade: 'sahih', sort_order: 10, note: 'The Prophet ﷺ confirmed Al-Fatiha as ruqyah.',
    arabic: 'بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ ۝ الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ ۝ الرَّحْمَٰنِ الرَّحِيمِ ۝ مَالِكِ يَوْمِ الدِّينِ ۝ إِيَّاكَ نَعْبُدُ وَإِيَّاكَ نَسْتَعِينُ ۝ اهْدِنَا الصِّرَاطَ الْمُسْتَقِيمَ ۝ صِرَاطَ الَّذِينَ أَنْعَمْتَ عَلَيْهِمْ غَيْرِ الْمَغْضُوبِ عَلَيْهِمْ وَلَا الضَّالِّينَ',
    transliteration: "Bismillahir-Rahmanir-Rahim. Alhamdu lillahi Rabbil-'alamin. Ar-Rahmanir-Rahim. Maliki yawmid-din. Iyyaka na'budu wa iyyaka nasta'in. Ihdinas-siratal-mustaqim. Siratal-ladhina an'amta 'alayhim, ghayril-maghdubi 'alayhim wa lad-dallin.",
    meaning: 'In the name of Allah, the Most Compassionate, the Most Merciful. All praise belongs to Allah, Lord of all worlds, the Most Compassionate, the Most Merciful, Master of the Day of Judgment. You alone we worship and You alone we ask for help. Guide us to the straight path: the path of those You have favoured, not those who earned anger or went astray.',
  },
  { id: 'ruqyah-kursi', item_key: 'ruqyah', ...kursi, repetitions: 'Once', reference: 'Abu Hurayra — Sahih al-Bukhari 2311.', grade: 'sahih', sort_order: 20, note: null },
  { id: 'ruqyah-baqarah', item_key: 'ruqyah', ...baqarahEnding, repetitions: 'Once', reference: 'Abu Mas’ud al-Ansari — Sahih al-Bukhari 5009; Sahih Muslim 807.', grade: 'sahih', sort_order: 30, note: null },
  ...suras.map(({ slug, ...sura }, index) => ({ ...sura, id: `ruqyah-${slug}`, item_key: 'ruqyah' as const, repetitions: 'Three times', reference: 'Aisha — Sahih al-Bukhari 5017.', grade: 'sahih' as const, sort_order: 40 + index, note: null })),
  {
    id: 'ruqyah-healing', item_key: 'ruqyah', title: 'Prayer for healing', repetitions: 'Once', sort_order: 50, grade: 'sahih', reference: 'Sahih al-Bukhari 5675; Sahih Muslim 2191.',
    arabic: 'اللَّهُمَّ رَبَّ النَّاسِ، أَذْهِبِ الْبَأْسَ، اشْفِ أَنْتَ الشَّافِي، لَا شِفَاءَ إِلَّا شِفَاؤُكَ، شِفَاءً لَا يُغَادِرُ سَقَمًا', transliteration: "Allahumma Rabban-nas, adhhibil-ba's, ishfi Antash-Shafi, la shifa'a illa shifa'uk, shifa'an la yughadiru saqama.", meaning: 'O Allah, Lord of mankind, remove the affliction. Heal — You are the Healer. There is no healing but Your healing, a healing that leaves behind no illness.', note: null,
  },
  {
    id: 'ruqyah-refuge', item_key: 'ruqyah', title: 'Refuge from every devil and evil eye', repetitions: 'Once', sort_order: 60, grade: 'sahih', reference: 'Ibn Abbas — Sahih al-Bukhari 3371.',
    arabic: 'أَعُوذُ بِكَلِمَاتِ اللَّهِ التَّامَّةِ مِنْ كُلِّ شَيْطَانٍ وَهَامَّةٍ، وَمِنْ كُلِّ عَيْنٍ لَامَّةٍ', transliteration: "A'udhu bi kalimatillahit-tammati min kulli shaytanin wa hammah, wa min kulli 'aynin lammah.", meaning: 'I seek refuge in the perfect words of Allah from every devil and harmful creature, and from every evil eye.', note: 'The Prophet ﷺ used these words to seek refuge for Hasan and Husayn.',
  },
  {
    id: 'ruqyah-sihr-araf', item_key: 'ruqyah', optional: true, title: 'Al-A’raf 7:117–122', repetitions: 'Once', sort_order: 70, grade: null, reference: 'Qur’an 7:117–122.',
    arabic: 'وَأَوْحَيْنَا إِلَىٰ مُوسَىٰ أَنْ أَلْقِ عَصَاكَ ۖ فَإِذَا هِيَ تَلْقَفُ مَا يَأْفِكُونَ ۝ فَوَقَعَ الْحَقُّ وَبَطَلَ مَا كَانُوا يَعْمَلُونَ ۝ فَغُلِبُوا هُنَالِكَ وَانقَلَبُوا صَاغِرِينَ ۝ وَأُلْقِيَ السَّحَرَةُ سَاجِدِينَ ۝ قَالُوا آمَنَّا بِرَبِّ الْعَالَمِينَ ۝ رَبِّ مُوسَىٰ وَهَارُونَ',
    transliteration: "Wa awhayna ila Musa an alqi 'asak, fa idha hiya talqafu ma ya'fikun. Fa waqa'al-haqqu wa batala ma kanu ya'malun. Faghulibu hunalika wanqalabu saghirin. Wa ulqiyas-saharatu sajidin. Qalu amanna bi Rabbil-'alamin. Rabbi Musa wa Harun.",
    meaning: 'We inspired Moses: “Throw your staff,” and at once it swallowed what they had faked. So the truth was established, and what they were doing came to nothing. They were defeated there and turned back humbled. The magicians fell down in prostration. They said, “We believe in the Lord of the worlds, the Lord of Moses and Aaron.”', note: null,
  },
  {
    id: 'ruqyah-sihr-yunus', item_key: 'ruqyah', optional: true, title: 'Yunus 10:79–82', repetitions: 'Once', sort_order: 80, grade: null, reference: 'Qur’an 10:79–82.',
    arabic: 'وَقَالَ فِرْعَوْنُ ائْتُونِي بِكُلِّ سَاحِرٍ عَلِيمٍ ۝ فَلَمَّا جَاءَ السَّحَرَةُ قَالَ لَهُم مُّوسَىٰ أَلْقُوا مَا أَنتُم مُّلْقُونَ ۝ فَلَمَّا أَلْقَوْا قَالَ مُوسَىٰ مَا جِئْتُم بِهِ السِّحْرُ ۖ إِنَّ اللَّهَ سَيُبْطِلُهُ ۖ إِنَّ اللَّهَ لَا يُصْلِحُ عَمَلَ الْمُفْسِدِينَ ۝ وَيُحِقُّ اللَّهُ الْحَقَّ بِكَلِمَاتِهِ وَلَوْ كَرِهَ الْمُجْرِمُونَ',
    transliteration: "Wa qala Fir'awnu'tuni bi kulli sahirin 'alim. Falamma ja'as-saharatu qala lahum Musa alqu ma antum mulqun. Falamma alqaw qala Musa ma ji'tum bihis-sihr. Innallaha sayubtiluh. Innallaha la yuslihu 'amalal-mufsidin. Wa yuhiqqullahul-haqqa bi kalimatihi wa law karihal-mujrimun.",
    meaning: 'Pharaoh said, “Bring me every skilled magician.” When the magicians came, Moses said to them, “Throw whatever you will throw.” When they had thrown, Moses said, “What you have brought is magic. Allah will make it come to nothing. Allah does not set right the work of those who spread corruption. Allah establishes the truth by His words, however much the criminals hate it.”', note: null,
  },
  {
    id: 'ruqyah-sihr-taha', item_key: 'ruqyah', optional: true, title: 'Ta-Ha 20:65–69', repetitions: 'Once', sort_order: 90, grade: null, reference: 'Qur’an 20:65–69.',
    arabic: 'قَالُوا يَا مُوسَىٰ إِمَّا أَن تُلْقِيَ وَإِمَّا أَن نَّكُونَ أَوَّلَ مَنْ أَلْقَىٰ ۝ قَالَ بَلْ أَلْقُوا ۖ فَإِذَا حِبَالُهُمْ وَعِصِيُّهُمْ يُخَيَّلُ إِلَيْهِ مِن سِحْرِهِمْ أَنَّهَا تَسْعَىٰ ۝ فَأَوْجَسَ فِي نَفْسِهِ خِيفَةً مُّوسَىٰ ۝ قُلْنَا لَا تَخَفْ إِنَّكَ أَنتَ الْأَعْلَىٰ ۝ وَأَلْقِ مَا فِي يَمِينِكَ تَلْقَفْ مَا صَنَعُوا ۖ إِنَّمَا صَنَعُوا كَيْدُ سَاحِرٍ ۖ وَلَا يُفْلِحُ السَّاحِرُ حَيْثُ أَتَىٰ',
    transliteration: "Qalu ya Musa imma an tulqiya wa imma an nakuna awwala man alqa. Qala bal alqu, fa idha hibaluhum wa 'isiyyuhum yukhayyalu ilayhi min sihrihim annaha tas'a. Fa awjasa fi nafsihi khifatan Musa. Qulna la takhaf innaka antal-a'la. Wa alqi ma fi yaminika talqaf ma sana'u. Innama sana'u kaydu sahir. Wa la yuflihus-sahiru haythu ata.",
    meaning: 'They said, “Moses, either you throw, or we will be the first to throw.” He said, “No, you throw.” Then, by their magic, their ropes and staffs seemed to him to be moving. Moses felt a fear within himself. We said, “Do not fear. It is you who are superior. Throw what is in your right hand; it will swallow what they have made. What they have made is only a magician’s trick, and a magician does not succeed wherever he goes.”', note: null,
  },
  {
    id: 'dua-calamity', item_key: 'daily_duas', title: 'Refuge from calamity and misfortune', repetitions: 'Once', sort_order: 10, grade: 'sahih', reference: 'Abu Hurayra — Sahih al-Bukhari 6616, 6347; Sahih Muslim 2707.',
    arabic: 'أَعُوذُ بِاللَّهِ مِنْ جَهْدِ الْبَلَاءِ، وَدَرَكِ الشَّقَاءِ، وَسُوءِ الْقَضَاءِ، وَشَمَاتَةِ الْأَعْدَاءِ', transliteration: "A'udhu billahi min jahdil-bala', wa darakish-shaqa', wa su'il-qada', wa shamatatil-a'da'.", meaning: 'I seek refuge in Allah from the hardship of severe trial, from being overtaken by misfortune, from an evil decree, and from the gloating of enemies.', note: null,
  },
  {
    id: 'dua-work', item_key: 'daily_duas', since: '2026-12-13', title: 'Refuge from poverty and injustice', repetitions: 'Once', sort_order: 20, grade: 'sahih', reference: 'Abu Hurayra — Abu Dawud 1544.',
    arabic: 'اللَّهُمَّ إِنِّي أَعُوذُ بِكَ مِنَ الْفَقْرِ وَالْقِلَّةِ وَالذِّلَّةِ، وَأَعُوذُ بِكَ مِنْ أَنْ أَظْلِمَ أَوْ أُظْلَمَ', transliteration: "Allahumma inni a'udhu bika minal-faqri wal-qillati wadh-dhillati, wa a'udhu bika min an azlima aw uzlam.", meaning: 'O Allah, I seek refuge in You from poverty, scarcity and humiliation, and I seek refuge in You from wronging others or being wronged.', note: 'Read each morning before going to work. The narration sets no time for it.',
  },
  {
    id: 'istighfar-short', item_key: 'istighfar', title: 'Istighfar', repetitions: 'Target: 100 a day', sort_order: 10, grade: 'sahih', reference: 'Sahih Muslim 2702; Sahih al-Bukhari 6307; Abu Dawud 1516.', arabic: 'أَسْتَغْفِرُ اللَّهَ', transliteration: 'Astaghfirullah.', meaning: "I seek Allah's forgiveness.", note: 'Split the count across the day and use the counter rather than estimating.',
  },
  {
    id: 'istighfar-full', item_key: 'istighfar', title: 'Fuller form', repetitions: 'As preferred within the daily count', sort_order: 20, grade: 'sahih', reference: 'The daily volume is established in Sahih Muslim 2702 and Sahih al-Bukhari 6307.', arabic: 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ الَّذِي لَا إِلَهَ إِلَّا هُوَ الْحَيُّ الْقَيُّومُ وَأَتُوبُ إِلَيْهِ', transliteration: "Astaghfirullahal-'Azim alladhi la ilaha illa Huwal-Hayyul-Qayyumu wa atubu ilayh.", meaning: 'I seek the forgiveness of Allah the Magnificent, besides whom there is no god, the Ever-Living, the Sustainer, and I turn to Him in repentance.', note: 'Surah Nuh 71:10–12 is the rationale for tracking volume; it is not part of the recitation.',
  },
]

export const ADHKAR_KEYS = ['morning_adhkar', 'evening_adhkar', 'ruqyah', 'daily_duas'] as const
export type AdhkarKey = (typeof ADHKAR_KEYS)[number]

/** The practices whose duas Settings can add, edit, remove and reorder. */
export const DUA_KEYS = ['morning_adhkar', 'evening_adhkar', 'daily_duas'] as const satisfies readonly DuaKey[]

export function isDuaKey(key: NasrContentItemKey): key is DuaKey {
  return DUA_KEYS.some((duaKey) => duaKey === key)
}

/** The guide items, in display order, that a practice is ticked off by. */
export function adhkarItemIds(content: readonly NasrContent[], key: AdhkarKey): string[] {
  return content.filter((item) => item.item_key === key && !item.optional).map((item) => item.id)
}

export function visibleTicks(content: readonly NasrContent[], ticks: ReadonlySet<string>): string[] {
  const ids = ADHKAR_KEYS.flatMap(key => [...adhkarItemIds(content, key), ...optionalItemIds(content, key)])
  return [...ids, ...readingIds].filter(id => ticks.has(id))
}

/** A practice's optional guide items, ticked on their own and never needed to complete it. */
export function optionalItemIds(content: readonly NasrContent[], key: AdhkarKey): string[] {
  return content.filter((item) => item.item_key === key && item.optional).map((item) => item.id)
}

/**
 * Whether a practice is done on a day, by the items its list held that day.
 * One that joined later is never needed, so ticking or unticking it leaves an
 * earlier day as it was. When every item joined later, ticking them all still
 * completes the day. Unticking one then does not undo it, because the day may
 * have been completed with the items since replaced; the guide offers an explicit
 * way to clear that saved completion once all current ticks are off.
 */
export function practiceDone(
  content: readonly NasrContent[],
  key: AdhkarKey,
  date: string,
  ticks: ReadonlySet<string>,
  was: boolean,
): boolean {
  const items = content.filter((item) => item.item_key === key && !item.optional)
  const due = items.filter((item) => !item.since || item.since <= date)
  return due.length > 0
    ? due.every((item) => ticks.has(item.id))
    : was || items.every((item) => ticks.has(item.id))
}
