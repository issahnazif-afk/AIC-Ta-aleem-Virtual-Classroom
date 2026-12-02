// The "Reading without harakat" classroom's course (src/lib/harakat/classroom.mjs): how a reader puts back the vowel
// signs that most Arabic books leave out, and reads on their own.
//
// The scheme follows the order the scholars teach the two sciences it rests on:
//   · the inside of a word (ḍabṭ al-bunyah) is ṣarf: al-Ḥamlāwī's Shadhā al-ʿArf fī Fann aṣ-Ṣarf and
//     Muḥyī ad-Dīn ʿAbd al-Ḥamīd's Durūs at-Taṣrīf (the verb, its forms, the derived nouns, the weak letters);
//   · the last letter of a word (ḍabṭ al-iʿrāb) is naḥw: the chapters of Ibn Ājurrūm's al-Muqaddimah al-Ājurrūmiyyah
//     (the signs of iʿrāb, the marfūʿāt, the manṣūbāt, the makhfūḍāt, the moods of the verb), with the worked style
//     of al-Jārim and Amīn's an-Naḥw al-Wāḍiḥ and Fuʾād Niʿmah's Mulakhkhaṣ Qawāʿid al-Lughah al-ʿArabiyyah.
// It is taught in five parts: the key, the fixed words, the inside (ṣarf), the ending (naḥw), the method.
//
// A topic: { id, part, ar, en, points: [[say, chalk]], work?: [{ plain, voc, how, en }], drill?, qs: [{ q, o, a }] }
//   say is spoken in the Sheikh's voice (plain English, recorded at build time by scripts/voice/narration-list.mjs);
//   chalk is what he writes on the board as he says it. work: worked examples: the board shows the line without
//   harakat, the Sheikh says how to read it, then the harakat appear. drill: the practice kind
//   (public/quran/data/harakat-practice.json, made by scripts/quran/harakat-practice.mjs from real āyāt).

export const PARTS = [
  { n: 1, ar: 'ٱلْمِفْتَاحُ', en: 'The key' },
  { n: 2, ar: 'ٱلْكَلِمَاتُ ٱلثَّابِتَةُ', en: 'Words that never change' },
  { n: 3, ar: 'دَاخِلُ ٱلْكَلِمَةِ: ٱلصَّرْفُ', en: 'The inside of the word (ṣarf)' },
  { n: 4, ar: 'آخِرُ ٱلْكَلِمَةِ: ٱلنَّحْوُ', en: 'The end of the word (naḥw)' },
  { n: 5, ar: 'ٱلْمَنْهَجُ', en: 'The method, and reading alone' },
];

export const TOPICS = [
  // ─── Part 1 · the key ───
  {
    id: 'key', part: 1, ar: 'لِمَاذَا تَخْتَفِي ٱلْحَرَكَاتُ؟', en: 'Why the harakat disappear, and how readers bring them back',
    points: [
      ['Assalamu alaykum. The Quran and books for children are printed with every haraka. Almost everything else in Arabic is not: books of hadith and fiqh, letters, newspapers, signs.', 'The Qur’an: every haraka. Other books: almost none.'],
      ['A good reader is not guessing. He puts the harakat back from three things: the shape of the word, its job in the sentence, and the meaning.', 'Shape · Job · Meaning'],
      ['Every word has two halves. The inside of the word is fixed by its pattern. The scholars call reading it correctly dabt al-bunyah, and its science is sarf.', 'The inside → its pattern → ṣarf (ضَبْطُ ٱلْبِنْيَةِ)'],
      ['The last letter changes with the word\'s job in the sentence. Reading it correctly is dabt al-iraab, and its science is nahw.', 'The last letter → its job → naḥw (ضَبْطُ ٱلْإِعْرَابِ)'],
      ['Look at these three letters, kaaf, taa, baa. Alone they could be kataba, he wrote; kutiba, it was written; or kutub, books. Only the sentence tells you which.', 'كتب → كَتَبَ · كُتِبَ · كُتُبٌ'],
      ['So this course goes in five steps: the clues the writing keeps, the words that never change, the inside of the word, the end of the word, and then a method to read any text on your own.', '1 Clues · 2 Fixed words · 3 Ṣarf · 4 Naḥw · 5 Method'],
      ['One comfort before we start. When you stop at the end of a sentence, you stop on a sukoon, so the ending is not pronounced. In connected reading, though, you must know it.', 'Stopping: the last letter takes sukūn'],
    ],
    work: [
      { plain: 'كتب الطالب الدرس', voc: 'كَتَبَ ٱلطَّالِبُ ٱلدَّرْسَ', en: 'The student wrote the lesson.', how: 'A verb first, then the one who did it, then what he wrote. So it is kataba at-taalibu ad-dars.' },
      { plain: 'قرأت كتب العلماء', voc: 'قَرَأْتُ كُتُبَ ٱلْعُلَمَاءِ', en: 'I read the books of the scholars.', how: 'The same letters, kaaf taa baa, are now kutub, books, because something is being read.' },
    ],
    qs: [
      { q: 'Which part of a word is fixed by its pattern?', o: ['The inside of the word', 'The last letter', 'Neither'], a: 0 },
      { q: 'Which science decides the last letter of a word?', o: ['Naḥw', 'Ṣarf', 'Tajwīd'], a: 0 },
      { q: 'When you stop at the end of a sentence, the last letter is read with…', o: ['sukūn', 'fatḥah', 'tanwīn'], a: 0 },
    ],
  },
  {
    id: 'clues', part: 1, ar: 'مَا تُخْبِرُكَ بِهِ ٱلْكِتَابَةُ', en: 'What the writing still tells you',
    points: [
      ['First, what is never lost. The long vowels are letters, so they are always written. In qaala, the alif tells you the qaaf has a fatha.', 'ا و ي are written: قال → قَالَ'],
      ['Before a long alif, a fatha. Before a long waw, a damma. Before a long yaa, a kasra.', 'ـَا · ـُو · ـِي'],
      ['A round taa at the end, the taa marbuta, always has a fatha before it.', 'ـَة: مَدْرَسَة · شَجَرَة'],
      ['An alif maqsura at the end, the yaa without dots, also has a fatha before it.', 'ـَى: عَلَى · هُدَى · مُوسَى'],
      ['An extra alif at the end of a noun is usually a sign of fathatan, the accusative with tanween.', 'كتابا → كِتَابًا'],
      ['The hamza tells you something too. A hamza under the alif always carries a kasra. A hamza on top carries a fatha or a damma.', 'إ = kasrah · أ = fatḥah or ḍammah'],
      ['After al, look at the next letter. If it is a sun letter, it takes a shadda and the laam is silent. If it is a moon letter, the laam takes a sukoon.', 'الشمس → ٱلشَّمْس · القمر → ٱلْقَمَر'],
      ['A waw at the end followed by a silent alif is the plural of a verb. The letter before the waw has a damma.', 'كتبوا → كَتَبُوا'],
    ],
    work: [
      { plain: 'هذه مدرسة كبيرة', voc: 'هَٰذِهِ مَدْرَسَةٌ كَبِيرَةٌ', en: 'This is a big school.', how: 'The round taa tells you a fatha before it: madrasa, kabeera. The yaa in kabeera is long, so the baa has a kasra.' },
      { plain: 'رأيت رجلا في المسجد', voc: 'رَأَيْتُ رَجُلًا فِي ٱلْمَسْجِدِ', en: 'I saw a man in the mosque.', how: 'The extra alif on rajulan is the fathatan. Meem is a moon letter, so the laam of al-masjid takes a sukoon.' },
    ],
    qs: [
      { q: 'What comes just before a tāʾ marbūṭah (ة)?', o: ['A fatḥah', 'A kasrah', 'A sukūn'], a: 0 },
      { q: 'A hamzah under the alif (إ) carries…', o: ['a kasrah', 'a fatḥah', 'a ḍammah'], a: 0 },
      { q: 'In كتابا the final alif usually tells you…', o: ['fatḥatān: كِتَابًا', 'a long ā sound at the end', 'the word is a verb'], a: 0 },
      { q: 'After ال, a sun letter (ش, س, ن…) takes…', o: ['a shaddah', 'a sukūn', 'nothing'], a: 0 },
    ],
  },

  // ─── Part 2 · words that never change ───
  {
    id: 'fixed', part: 2, ar: 'ٱلْكَلِمَاتُ ٱلَّتِي لَا تَتَغَيَّرُ', en: 'The words that are always read the same way',
    points: [
      ['A large part of any text is small words that are always read the same way. The scholars call them mabni: built, they do not change. Learn them by heart once, and half the page is already read.', 'Mabnī: always the same'],
      ['The prepositions: min, ila, an, ala, fee, and the ones joined to the next word: bi, li, ka.', 'مِنْ · إِلَى · عَنْ · عَلَى · فِي · بِـ · لِـ · كَـ'],
      ['The pronouns: huwa, hiya, hum, anta, anti, antum, ana, nahnu.', 'هُوَ · هِيَ · هُمْ · أَنْتَ · أَنْتِ · أَنْتُمْ · أَنَا · نَحْنُ'],
      ['The pointing words and the relative words: haadha, haadhihi, dhaalika, tilka, alladhee, allatee, alladheena.', 'هَٰذَا · هَٰذِهِ · ذَٰلِكَ · تِلْكَ · ٱلَّذِي · ٱلَّتِي · ٱلَّذِينَ'],
      ['The question words: man, maa, maadha, ayna, mataa, kayfa, limaadha, hal, kam.', 'مَنْ · مَا · مَاذَا · أَيْنَ · مَتَى · كَيْفَ · لِمَاذَا · هَلْ · كَمْ'],
      ['And the particles: qad, lam, lan, laa, thumma, aw, bal, idhaa, idh, law, illaa, inna, anna, laakinna, laalla.', 'قَدْ · لَمْ · لَنْ · لَا · ثُمَّ · أَوْ · بَلْ · إِذَا · إِذْ · لَوْ · إِلَّا'],
      ['The joined pronouns are fixed too: hu, haa, hum, ka, kum, ee, naa. Only one thing moves: hu becomes hi, and hum becomes him, after a kasra or a yaa.', 'لَهُ · مِنْهُ ← but → بِهِ · فِيهِ · عَلَيْهِمْ'],
    ],
    work: [
      { plain: 'هو الذي في المسجد', voc: 'هُوَ ٱلَّذِي فِي ٱلْمَسْجِدِ', en: 'He is the one who is in the mosque.', how: 'Three fixed words, huwa, alladhee, fee. Only al-masjid is left, and after fee it takes a kasra.' },
      { plain: 'هل ذهبت إلى المسجد', voc: 'هَلْ ذَهَبْتَ إِلَى ٱلْمَسْجِدِ', en: 'Did you go to the mosque?', how: 'Hal and ila are fixed. The verb is dhahabta, you went, because someone is being asked.' },
    ],
    qs: [
      { q: 'Choose the right reading of عليه', o: ['عَلَيْهِ', 'عَلَيْهُ', 'عَلِيهِ'], a: 0 },
      { q: 'Choose the right reading of منه', o: ['مِنْهُ', 'مِنْهِ', 'مَنْهُ'], a: 0 },
      { q: 'Words that never change their harakat are called…', o: ['mabnī', 'muʿrab', 'majrūr'], a: 0 },
    ],
  },
  {
    id: 'twins', part: 2, ar: 'كَلِمَاتٌ مُتَشَابِهَةٌ', en: 'Look-alike words: the meaning decides',
    points: [
      ['Some fixed words share the same letters. Then the meaning decides. The first pair: min, from, and man, who.', 'من → مِنْ from / of · مَنْ who / whoever'],
      ['If it means from or of, read min. If it means who or whoever, read man.', 'مِنَ ٱلْمَسْجِدِ · مَنْ جَاءَ؟'],
      ['The second family: in, an, inna, anna. Look at the word after it. A verb after it: in, if, or an, to. A noun or a pronoun after it: inna or anna.', 'Verb after → إِنْ / أَنْ · noun after → إِنَّ / أَنَّ'],
      ['Inna with a kasra comes at the start of a sentence, and after the verb qaala, to say. Anna with a fatha comes inside a sentence, after verbs like knew or heard.', 'قَالَ إِنَّ… · عَلِمْتُ أَنَّ…'],
      ['The third pair: lammaa, when, or not yet, and limaa, for what.', 'لَمَّا = when · لِمَا = for what'],
      ['And illaa, except, against alaa, is it not, or indeed.', 'إِلَّا except · أَلَا indeed'],
    ],
    work: [
      { plain: 'من خرج من بيته', voc: 'مَنْ خَرَجَ مِنْ بَيْتِهِ', en: 'Whoever went out of his house.', how: 'The first one is followed by a verb and means whoever: man. The second means out of: min.' },
      { plain: 'قال إن الله غفور', voc: 'قَالَ إِنَّ ٱللَّهَ غَفُورٌ', en: 'He said: Allah is forgiving.', how: 'After qaala, and before a noun, it is inna with a kasra and a shadda.' },
      { plain: 'أريد أن أتعلم', voc: 'أُرِيدُ أَنْ أَتَعَلَّمَ', en: 'I want to learn.', how: 'A verb comes after it, so it is an, to. We will see later that it gives the verb a fatha.' },
    ],
    drill: 'twin',
    qs: [
      { q: 'In "من جاء؟" (who came?), من is read…', o: ['مَنْ', 'مِنْ', 'مُنْ'], a: 0 },
      { q: 'At the start of a sentence, before a noun: ان is read…', o: ['إِنَّ', 'أَنَّ', 'أَنْ'], a: 0 },
      { q: 'Before a verb, meaning "to": ان is read…', o: ['أَنْ', 'إِنَّ', 'أَنَّ'], a: 0 },
    ],
  },

  // ─── Part 3 · the inside of the word (ṣarf) ───
  {
    id: 'root', part: 3, ar: 'ٱلْجِذْرُ وَٱلْوَزْنُ', en: 'Root and pattern: the scale of faʿala',
    points: [
      ['Now the inside of the word. Most Arabic words are built from a root of three letters, poured into a pattern. The pattern carries the harakat.', 'Root (3 letters) + pattern → the harakat'],
      ['The scholars weigh every word on a scale made of three letters: faa, ayn, laam. The first root letter is the faa, the second the ayn, the third the laam.', 'ٱلْمِيزَانُ: ف ع ل'],
      ['Kaatib, a writer, weighs faa-il. Maktoob, written, weighs maf-ool. Maktab, a desk or office, weighs maf-al. Kitaab, a book, weighs fi-aal.', 'كَاتِب = فَاعِل · مَكْتُوب = مَفْعُول · مَكْتَب = مَفْعَل · كِتَاب = فِعَال'],
      ['So once you know the pattern, you know the harakat of every word made on it. A thousand words, a few dozen patterns.', 'Know the pattern → know the harakat'],
      ['To find the root: take away the joined letters in front, waw, faa, bi, li, al. Take away the endings, the pronouns and the plural endings. Then look for three letters that carry the meaning.', 'Remove: و ف ب ل ال … ـه ـهم ـون ـات'],
      ['The letters that are added to roots are few. The scholars gathered them in one word: saaltumooneehaa.', 'Added letters: سَأَلْتُمُونِيهَا'],
    ],
    work: [
      { plain: 'والمكتوبات', voc: 'وَٱلْمَكْتُوبَاتُ', en: 'and the written things', how: 'Take away wa and al, then the plural aat. Maktoob is left: the pattern maf-ool, from kaaf taa baa.' },
      { plain: 'مسلمون', voc: 'مُسْلِمُونَ', en: 'Muslims', how: 'Take away the plural oon. Muslim is left: the root seen laam meem, on the pattern muf-il.' },
    ],
    drill: 'root',
    qs: [
      { q: 'On the scale (فعل), كَاتِب weighs…', o: ['فَاعِل', 'مَفْعُول', 'فِعَال'], a: 0 },
      { q: 'On the scale, مَكْتُوب weighs…', o: ['مَفْعُول', 'فَاعِل', 'مَفْعَل'], a: 0 },
      { q: 'What is the root of ٱلْمُسْلِمُونَ?', o: ['س ل م', 'م س ل', 'ل م و'], a: 0 },
      { q: 'What carries the harakat of a word?', o: ['Its pattern (wazn)', 'Its root', 'Its first letter only'], a: 0 },
    ],
  },
  {
    id: 'past', part: 3, ar: 'ٱلْفِعْلُ ٱلْمَاضِي', en: 'The past verb, active and passive',
    points: [
      ['The past verb, the maadi. With three letters it has three shapes: fa-ala, fa-ila and fa-ula. The first letter always has a fatha, and the last has a fatha too.', 'فَعَلَ · فَعِلَ · فَعُلَ'],
      ['The middle vowel belongs to the verb, and you learn it with the verb. Fa-ala is the most common: kataba, fataha, jalasa. Then fa-ila: alima, shariba. Fa-ula is rare: karuma, kaburu.', 'كَتَبَ · عَلِمَ · كَرُمَ'],
      ['The endings for the person are fixed. Katabtu, I wrote. Katabta, you wrote. Katabnaa, we wrote. Kataboo, they wrote. Katabat, she wrote.', 'كَتَبْتُ · كَتَبْتَ · كَتَبْتِ · كَتَبْنَا · كَتَبُوا · كَتَبَتْ'],
      ['A rule that is never broken: before tu, ta, ti, naa and the noon of the women, the last root letter takes a sukoon.', 'كَتَبْـ + تُ → كَتَبْتُ'],
      ['The passive, it was done, has its own pattern: fu-ila. A damma on the first letter, a kasra before the last. Kutiba, it was written.', 'ٱلْمَجْهُول: فُعِلَ → كُتِبَ'],
      ['How do you know which one? If someone is named after the verb as the one who did it, it is active. If the thing it was done to comes after it, and nobody did it, it is passive.', 'Who did it? → active · Only what it was done to? → passive'],
    ],
    work: [
      { plain: 'كتب المعلم الدرس', voc: 'كَتَبَ ٱلْمُعَلِّمُ ٱلدَّرْسَ', en: 'The teacher wrote the lesson.', how: 'The one who did it, the teacher, is named after the verb. So it is active: kataba.' },
      { plain: 'كتب عليكم الصيام', voc: 'كُتِبَ عَلَيْكُمُ ٱلصِّيَامُ', en: 'Fasting has been prescribed for you (al-Baqarah 2:183).', how: 'Nobody is named as the doer, only what was prescribed. So it is passive: kutiba, and as-siyaamu takes the raised ending.' },
    ],
    drill: 'voice',
    qs: [
      { q: 'Choose the passive: "it was written"', o: ['كُتِبَ', 'كَتَبَ', 'كَتَّبَ'], a: 0 },
      { q: 'Choose "I wrote"', o: ['كَتَبْتُ', 'كَتَبَتْ', 'كَتَبْتَ'], a: 0 },
      { q: 'The past passive pattern is…', o: ['فُعِلَ', 'فَعَلَ', 'فُعُلَ'], a: 0 },
    ],
  },
  {
    id: 'present', part: 3, ar: 'ٱلْمُضَارِعُ وَٱلْأَمْرُ', en: 'The present verb and the command',
    points: [
      ['The present verb, the mudaari, starts with one of four letters: hamza, noon, yaa, taa. The scholars remember them as anaytu.', 'أ ن ي ت (أَنَيْتُ)'],
      ['The key rule for its first vowel: if the past verb has four letters, the first letter takes a damma. For every other verb, a fatha.', 'Past of 4 letters → يُـ · all others → يَـ'],
      ['So, akrama gives yukrimu, allama gives yuallimu, qaatala gives yuqaatilu. But kataba gives yaktubu, and istaghfara gives yastaghfiru.', 'أَكْرَمَ يُكْرِمُ · عَلَّمَ يُعَلِّمُ · كَتَبَ يَكْتُبُ · ٱسْتَغْفَرَ يَسْتَغْفِرُ'],
      ['The middle vowel of a three-letter verb is learned with the verb: yaktubu, yajlisu, yaftahu. A good dictionary writes it after the verb.', 'يَكْتُبُ · يَجْلِسُ · يَفْتَحُ'],
      ['The passive present has a damma on the first letter and a fatha before the last, for every verb: yuktabu, it is written. Yukramu, he is honoured.', 'ٱلْمَجْهُول: يُفْعَلُ → يُكْتَبُ · يُكْرَمُ'],
      ['The command: drop the first letter. If the next letter has a sukoon, put a joining alif in front. Uktub, ijlis, iftah. Its alif takes a damma if the middle vowel is a damma, otherwise a kasra.', 'ٱكْتُبْ · ٱجْلِسْ · ٱفْتَحْ'],
      ['A verb with four letters in the past keeps its hamza in the command, with a fatha: akrim, honour.', 'أَكْرِمْ'],
    ],
    work: [
      { plain: 'يعلمهم الكتاب', voc: 'يُعَلِّمُهُمُ ٱلْكِتَابَ', en: 'He teaches them the Book.', how: 'From allama, four letters with the shadda. So the yaa takes a damma, and there is a kasra before the last: yuallimuhum.' },
      { plain: 'يكتب الطالب', voc: 'يَكْتُبُ ٱلطَّالِبُ', en: 'The student writes.', how: 'From kataba, three letters, so the yaa takes a fatha: yaktubu.' },
    ],
    drill: 'prefix',
    qs: [
      { q: 'The present of أَكْرَمَ is…', o: ['يُكْرِمُ', 'يَكْرُمُ', 'يَكْرِمُ'], a: 0 },
      { q: 'The present of ٱسْتَغْفَرَ is…', o: ['يَسْتَغْفِرُ', 'يُسْتَغْفِرُ', 'يَسْتَغْفَرُ'], a: 0 },
      { q: '"It is written" (passive present) is…', o: ['يُكْتَبُ', 'يَكْتُبُ', 'يُكْتِبُ'], a: 0 },
      { q: 'The command from يَجْلِسُ is…', o: ['ٱجْلِسْ', 'ٱجْلُسْ', 'جَلِسْ'], a: 0 },
    ],
  },
  {
    id: 'forms', part: 3, ar: 'أَوْزَانُ ٱلْفِعْلِ ٱلْمَزِيدِ', en: 'The added forms of the verb (II to X)',
    points: [
      ['Letters added to a three-letter root make new verbs with new meanings. Each has its own pattern, so each has fixed harakat. Learn these nine and you can read most verbs you will ever meet.', 'ٱلْمَزِيدُ: 9 patterns'],
      ['Fa-ala with a shadda, yufa-ilu: allama, to teach. Writing does not show the shadda, so you must know the word.', 'II فَعَّلَ يُفَعِّلُ تَفْعِيل · عَلَّمَ'],
      ['Faa-ala, an alif after the first letter: jaahada, qaatala. Af-ala, a hamza in front: aslama, akrama.', 'III فَاعَلَ يُفَاعِلُ · IV أَفْعَلَ يُفْعِلُ إِفْعَال'],
      ['Tafa-ala, a taa in front and a shadda: taallama, to learn. Tafaa-ala, a taa in front and an alif: taaawana, to help each other.', 'V تَفَعَّلَ يَتَفَعَّلُ · VI تَفَاعَلَ يَتَفَاعَلُ'],
      ['Infa-ala, alif and noon in front: inqalaba. Ifta-ala, a taa after the first root letter: ijtama-a, ikhtalafa.', 'VII ٱنْفَعَلَ يَنْفَعِلُ · VIII ٱفْتَعَلَ يَفْتَعِلُ'],
      ['Istaf-ala, alif seen taa in front: istaghfara, to ask forgiveness.', 'X ٱسْتَفْعَلَ يَسْتَفْعِلُ ٱسْتِفْعَال'],
      ['The rule for all of them: in the active, there is a kasra before the last letter of the present. In the passive, a fatha. Forms five and six keep a fatha.', 'يُعَلِّمُ (active) · يُعَلَّمُ (passive) · يَتَعَلَّمُ'],
      ['The doer and the done-to of all these forms: put meem with a damma in place of the first letter of the present. A kasra before the last for the doer, a fatha for the done-to.', 'مُعَلِّم teacher · مُعَلَّم taught · مُسْتَغْفِر · مُجْتَهِد'],
    ],
    work: [
      { plain: 'استغفروا ربكم', voc: 'ٱسْتَغْفِرُوا رَبَّكُمْ', en: 'Ask your Lord for forgiveness.', how: 'Alif seen taa in front of ghayn faa raa: form ten, istaf-iloo, a command to many.' },
      { plain: 'اجتمع المسلمون في المسجد', voc: 'ٱجْتَمَعَ ٱلْمُسْلِمُونَ فِي ٱلْمَسْجِدِ', en: 'The Muslims gathered in the mosque.', how: 'A taa after the first root letter, jeem: form eight, ijtama-a. Muslimoon is the doer of form four: muf-il.' },
    ],
    drill: 'form',
    qs: [
      { q: 'Which form is ٱسْتَغْفَرَ?', o: ['X ٱسْتَفْعَلَ', 'VIII ٱفْتَعَلَ', 'VII ٱنْفَعَلَ'], a: 0 },
      { q: 'Which form is جَاهَدَ?', o: ['III فَاعَلَ', 'II فَعَّلَ', 'VI تَفَاعَلَ'], a: 0 },
      { q: 'The one who teaches is…', o: ['مُعَلِّم', 'مُعَلَّم', 'مَعْلُوم'], a: 0 },
      { q: 'The present of تَعَلَّمَ is…', o: ['يَتَعَلَّمُ', 'يُتَعَلِّمُ', 'يَتَعَلِّمُ'], a: 0 },
    ],
  },
  {
    id: 'nouns', part: 3, ar: 'أَوْزَانُ ٱلْأَسْمَاءِ', en: 'The patterns of nouns',
    points: [
      ['Nouns have patterns too, and each pattern has a meaning. Faa-il is the one who does it: aalim, a scholar. Maf-ool is the one it is done to: maloom, known.', 'فَاعِل → عَالِم · مَفْعُول → مَعْلُوم'],
      ['Fa-eel and fa-ool describe a lasting quality: kareem, raheem, ghafoor, saboor. Fa-aal is one who does it a lot, or a trade: ghaffaar, najjaar.', 'فَعِيل كَرِيم · فَعُول غَفُور · فَعَّال غَفَّار'],
      ['Maf-al and maf-il are places and times: maktab, majlis, masjid.', 'مَفْعَل / مَفْعِل → مَكْتَب · مَجْلِس · مَسْجِد'],
      ['Mif-aal, mif-al and mif-ala are tools: miftaah, a key; minbar; mikansa, a broom.', 'مِفْعَال مِفْتَاح · مِفْعَل مِنْبَر · مِفْعَلَة مِكْنَسَة'],
      ['Af-al means more, or most: akbar, ahsan, alam. Its feminine is fu-laa: kubraa, husnaa. Colours are af-al too: ahmar, and the feminine fa-laa: hamraa.', 'أَفْعَل أَكْبَر · فُعْلَى كُبْرَى · أَحْمَر حَمْرَاء'],
      ['The masdar, the name of the action, has a fixed pattern in the added forms: taleem, islaam, istighfaar. For three-letter verbs it must be learned: ilm, dukhool, kitaaba.', 'تَعْلِيم · إِسْلَام · ٱسْتِغْفَار · عِلْم · دُخُول · كِتَابَة'],
    ],
    work: [
      { plain: 'الله غفور رحيم', voc: 'ٱللَّهُ غَفُورٌ رَحِيمٌ', en: 'Allah is Forgiving, Merciful.', how: 'Ghafoor is fa-ool, raheem is fa-eel. The patterns give us everything but the endings.' },
      { plain: 'جلس العالم في المجلس', voc: 'جَلَسَ ٱلْعَالِمُ فِي ٱلْمَجْلِسِ', en: 'The scholar sat in the gathering place.', how: 'Aalim is faa-il, the one who knows. Majlis is maf-il, the place of sitting.' },
    ],
    drill: 'noun',
    qs: [
      { q: 'The place where one bows down (sajada) is…', o: ['مَسْجِد', 'سَاجِد', 'مَسْجُود'], a: 0 },
      { q: 'مِفْتَاح (a key) is on the pattern of…', o: ['a tool: مِفْعَال', 'a place: مَفْعَل', 'a doer: فَاعِل'], a: 0 },
      { q: 'One who is known is…', o: ['مَعْلُوم', 'عَالِم', 'عَلِيم'], a: 0 },
    ],
  },
  {
    id: 'plurals', part: 3, ar: 'ٱلْمُثَنَّى وَٱلْجُمُوعُ', en: 'Duals and plurals',
    points: [
      ['The dual adds aani, or aynee in the other cases: kitaabaani, kitaabayni.', 'كِتَابَانِ · كِتَابَيْنِ'],
      ['The sound masculine plural adds oona, or eena: muslimoona, muslimeena. Its noon always has a fatha.', 'مُسْلِمُونَ · مُسْلِمِينَ'],
      ['The sound feminine plural adds aat: muslimaat. Remember this: it never takes a fatha at the end. Where others take a fatha, it takes a kasra.', 'مُسْلِمَاتٌ · رَأَيْتُ ٱلْمُسْلِمَاتِ'],
      ['The broken plurals change the inside of the word, on their own patterns. Af-aal: amaal, aqlaam. Fu-ool: quloob, uloom. Fi-aal: rijaal, jibaal. Fu-ul: kutub, rusul.', 'أَفْعَال أَعْمَال · فُعُول قُلُوب · فِعَال رِجَال · فُعُل كُتُب'],
      ['Fu-alaa: ulamaa. Afilaa: anbiyaa. Mafaa-il: masaajid. Mafaa-eel: mafaateeh. Fawaa-il: qawaaid.', 'فُعَلَاء عُلَمَاء · أَفْعِلَاء أَنْبِيَاء · مَفَاعِل مَسَاجِد · مَفَاعِيل مَفَاتِيح'],
      ['When you meet a word with an alif after its second letter and two letters after it, think mafaa-il. When you meet alif at the start and alif before the last, think af-aal.', 'مـ ـا ـ ـ → مَفَاعِل · أ ـ ـ ا ـ → أَفْعَال'],
    ],
    work: [
      { plain: 'المساجد بيوت الله', voc: 'ٱلْمَسَاجِدُ بُيُوتُ ٱللَّهِ', en: 'The mosques are the houses of Allah.', how: 'Masaajid is mafaa-il. Buyoot is fu-ool, the plural of bayt.' },
      { plain: 'العلماء ورثة الأنبياء', voc: 'ٱلْعُلَمَاءُ وَرَثَةُ ٱلْأَنْبِيَاءِ', en: 'The scholars are the heirs of the prophets.', how: 'Ulamaa is fu-alaa, anbiyaa is afilaa. Waratha is the plural of waarith.' },
    ],
    drill: 'plural',
    qs: [
      { q: 'The plural of قَلْب on the pattern فُعُول is…', o: ['قُلُوب', 'قِلَاب', 'أَقْلَاب'], a: 0 },
      { q: 'رَأَيْتُ ٱلْمُسْلِمَات… ends with…', o: ['a kasrah: ٱلْمُسْلِمَاتِ', 'a fatḥah: ٱلْمُسْلِمَاتَ', 'a ḍammah'], a: 0 },
      { q: 'مَسَاجِد is on the pattern…', o: ['مَفَاعِل', 'أَفْعَال', 'فُعُول'], a: 0 },
    ],
  },
  {
    id: 'weak', part: 3, ar: 'ٱلْمُعْتَلُّ وَٱلْمُضَعَّفُ وَٱلشَّدَّةُ', en: 'Weak letters, doubled roots, and hidden shaddas',
    points: [
      ['Roots with waw or yaa are called weak. Their long letters move, so they need care.', 'ٱلْمُعْتَلّ: و ي'],
      ['A waw or yaa in the middle, the hollow verb: qaala, yaqoolu, qul. Baa-a, yabee-u, bi. The long vowel shortens when the next letter has a sukoon: qultu, lam yaqul.', 'قَالَ يَقُولُ قُلْ · قُلْتُ · لَمْ يَقُلْ'],
      ['A waw or yaa at the end, the defective verb: da-aa, yad-oo. Ramaa, yarmee. Sa-aa, yas-aa.', 'دَعَا يَدْعُو · رَمَى يَرْمِي · سَعَى يَسْعَى'],
      ['A waw at the start often drops in the present: wa-ada, ya-idu. Wajada, yajidu.', 'وَعَدَ يَعِدُ · وَجَدَ يَجِدُ'],
      ['When the second and third root letters are the same, they join with a shadda: madda, yamuddu, hajja. But they separate before tu and naa: madadtu.', 'مَدَّ يَمُدُّ · مَدَدْتُ'],
      ['Where does a hidden shadda hide? In doubled roots. In forms two and five. After al with a sun letter. And in a few fixed words: thumma, inna, alladhee, illaa.', 'Shaddah: مَدَّ · عَلَّمَ · تَعَلَّمَ · ٱلشَّمْس · ثُمَّ · إِنَّ'],
    ],
    work: [
      { plain: 'قال لم أقل ذلك', voc: 'قَالَ: لَمْ أَقُلْ ذَٰلِكَ', en: 'He said: I did not say that.', how: 'Qaala is the hollow verb. After lam, the end has a sukoon, so the long oo shortens: lam aqul.' },
      { plain: 'يدعو ربه', voc: 'يَدْعُو رَبَّهُ', en: 'He calls upon his Lord.', how: 'Da-aa ends in a waw, so its present is yad-oo. Rabb is a doubled root, so it has a shadda.' },
    ],
    drill: 'weak',
    qs: [
      { q: 'The present of قَالَ is…', o: ['يَقُولُ', 'يَقَالُ', 'يُقِيلُ'], a: 0 },
      { q: '"I said" is…', o: ['قُلْتُ', 'قَالْتُ', 'قِلْتُ'], a: 0 },
      { q: 'The present of وَعَدَ is…', o: ['يَعِدُ', 'يَوْعَدُ', 'يُوعِدُ'], a: 0 },
    ],
  },

  // ─── Part 4 · the end of the word (naḥw), in the order of al-Ājurrūmiyyah ───
  {
    id: 'signs', part: 4, ar: 'ٱلْإِعْرَابُ وَعَلَامَاتُهُ', en: 'Iʿrāb: the four cases and their signs',
    points: [
      ['Now the end of the word. The scholars define irab as the change at the end of a word, because of what comes before it.', 'ٱلْإِعْرَابُ: the end changes with what governs it'],
      ['There are four states. Raf, the raised state, marfoo. Nasb, marked with a fatha, mansoob. Jarr, marked with a kasra, majroor. And jazm, for verbs only, majzoom.', 'رَفْع · نَصْب · جَرّ · جَزْم'],
      ['The main signs: a damma for raf, a fatha for nasb, a kasra for jarr, a sukoon for jazm. With tanween when the noun is indefinite.', 'ـُ ـٌ · ـَ ـً · ـِ ـٍ · ـْ'],
      ['Some words use letters instead. The sound plural: oona in raf, eena in nasb and jarr. The dual: aani in raf, ayni in nasb and jarr.', 'ـُونَ / ـِينَ · ـَانِ / ـَيْنِ'],
      ['The five nouns, abu, akhu, hamu, fu, dhu, take waw, alif, yaa: aboo, abaa, abee.', 'أَبُو · أَبَا · أَبِي'],
      ['And some words never change their end at all: the fixed words, and the past verb. Do not look for an irab there.', 'Mabnī: no iʿrāb to find'],
    ],
    work: [
      { plain: 'جاء أبو بكر', voc: 'جَاءَ أَبُو بَكْرٍ', en: 'Abu Bakr came.', how: 'Abu is the one who came, so it is raised. Its sign is the waw. Bakr comes after it in an idaafa, so it is majroor.' },
      { plain: 'رأيت المعلمين', voc: 'رَأَيْتُ ٱلْمُعَلِّمِينَ', en: 'I saw the teachers.', how: 'The teachers are what I saw, so mansoob. In this plural, nasb is shown by eena.' },
    ],
    drill: 'caseAll',
    qs: [
      { q: 'The sign of naṣb in a singular noun is…', o: ['a fatḥah', 'a kasrah', 'a ḍammah'], a: 0 },
      { q: 'Which state is for verbs only?', o: ['jazm', 'jarr', 'naṣb'], a: 0 },
      { q: 'In the sound masculine plural, raf is shown by…', o: ['ـُونَ', 'ـِينَ', 'ـَاتِ'], a: 0 },
    ],
  },
  {
    id: 'raised', part: 4, ar: 'ٱلْمَرْفُوعَاتُ', en: 'The raised words: the sentence and its pillars',
    points: [
      ['Every sentence is one of two kinds. A nominal sentence starts with a noun. A verbal sentence starts with a verb.', 'جُمْلَة ٱسْمِيَّة · جُمْلَة فِعْلِيَّة'],
      ['In a nominal sentence, the subject, the mubtada, and the news about it, the khabar, are both marfoo.', 'ٱلْعِلْمُ نُورٌ'],
      ['In a verbal sentence, the one who did the action, the faa-il, is marfoo. It comes after the verb.', 'قَرَأَ ٱلطَّالِبُ'],
      ['If the verb is passive, the thing it was done to takes the doer\'s place, and is marfoo too. The scholars call it naa-ib al-faa-il.', 'كُتِبَ ٱلدَّرْسُ'],
      ['A clue for the faa-il: when the doers come after the verb, the verb stays singular. Dhahaba at-tullaab: the students went.', 'ذَهَبَ ٱلطُّلَّابُ'],
      ['So the first noun of a sentence, and the first noun after a verb, are usually raised. Start there.', 'First noun → usually marfūʿ'],
    ],
    work: [
      { plain: 'العلم نور', voc: 'ٱلْعِلْمُ نُورٌ', en: 'Knowledge is light.', how: 'It starts with a noun: al-ilmu is the mubtada, and noorun is the khabar. Both are raised, the khabar with tanween.' },
      { plain: 'خلق الله السماوات والأرض', voc: 'خَلَقَ ٱللَّهُ ٱلسَّمَاوَاتِ وَٱلْأَرْضَ', en: 'Allah created the heavens and the earth.', how: 'A verb, then Allahu, the doer, raised. The heavens were created: a feminine plural, so its nasb is a kasra. Al-arda follows it with a fatha.' },
    ],
    drill: 'caseNom',
    qs: [
      { q: 'In ٱلْعِلْمُ نُورٌ, نُورٌ is…', o: ['the khabar, marfūʿ', 'the mubtadaʾ, manṣūb', 'majrūr'], a: 0 },
      { q: 'The one who did the action (fāʿil) is…', o: ['marfūʿ', 'manṣūb', 'majrūr'], a: 0 },
      { q: 'Read: ذهب الطلاب', o: ['ذَهَبَ ٱلطُّلَّابُ', 'ذَهَبَ ٱلطُّلَّابَ', 'ذُهِبَ ٱلطُّلَّابِ'], a: 0 },
    ],
  },
  {
    id: 'accus', part: 4, ar: 'ٱلْمَنْصُوبَاتُ', en: 'The words with a fatḥah: objects, and other manṣūb words',
    points: [
      ['What the action falls on, the maf-ool bihi, is mansoob. Qara-a at-taalibu al-kitaaba.', 'قَرَأَ ٱلطَّالِبُ ٱلْكِتَابَ'],
      ['The state of the doer at that moment, the haal, is mansoob, and usually indefinite. Jaa-a mus-ri-an: he came hurrying.', 'ٱلْحَال: جَاءَ مُسْرِعًا'],
      ['The noun after a number from eleven to ninety-nine, the tamyeez, is mansoob and singular. Ishroona kitaaban.', 'ٱلتَّمْيِيز: عِشْرُونَ كِتَابًا'],
      ['Time and place words, the zarf, are mansoob: yawma, inda, qabla, bada, fawqa, tahta, hawla.', 'ٱلظَّرْف: يَوْمَ · عِنْدَ · قَبْلَ · بَعْدَ · فَوْقَ · تَحْتَ'],
      ['The verb\'s own masdar after it, to stress it or describe it, is mansoob: dhakartu Allaha dhikran katheeran.', 'ٱلْمَفْعُول ٱلْمُطْلَق: ذِكْرًا كَثِيرًا'],
      ['Remember the written clue: an alif after an indefinite noun is the fathatan of a mansoob word.', 'ـًا = manṣūb'],
    ],
    work: [
      { plain: 'جاء الطالب مسرعا', voc: 'جَاءَ ٱلطَّالِبُ مُسْرِعًا', en: 'The student came hurrying.', how: 'At-taalibu is the doer, raised. Musri-an tells us how he was as he came: a haal, mansoob, with the alif of tanween.' },
      { plain: 'صمت يوم الخميس', voc: 'صُمْتُ يَوْمَ ٱلْخَمِيسِ', en: 'I fasted on Thursday.', how: 'Yawma is a time word, mansoob. Al-khamees is in idaafa after it, so majroor.' },
    ],
    drill: 'caseAcc',
    qs: [
      { q: 'In جَاءَ مُسْرِعًا, the word مُسْرِعًا is…', o: ['ḥāl, manṣūb', 'fāʿil, marfūʿ', 'majrūr'], a: 0 },
      { q: 'Read: قرأ الطالب الكتاب', o: ['قَرَأَ ٱلطَّالِبُ ٱلْكِتَابَ', 'قَرَأَ ٱلطَّالِبَ ٱلْكِتَابُ', 'قُرِئَ ٱلطَّالِبِ ٱلْكِتَابِ'], a: 0 },
      { q: 'Time words like يَوْم and عِنْد are usually…', o: ['manṣūb', 'marfūʿ', 'majzūm'], a: 0 },
    ],
  },
  {
    id: 'genitive', part: 4, ar: 'ٱلْمَجْرُورَاتُ وَٱلتَّوَابِعُ', en: 'The words with a kasrah, and the words that follow',
    points: [
      ['A noun after a preposition is majroor: fee al-masjidi, mina al-bayti, ilaa allaahi.', 'فِي ٱلْمَسْجِدِ · مِنَ ٱلْبَيْتِ'],
      ['The idaafa, a noun owned by the next noun: kitaabu allaahi, baabu al-masjidi. The second noun is always majroor.', 'كِتَابُ ٱللَّهِ · بَابُ ٱلْمَسْجِدِ'],
      ['The first noun of an idaafa never has al and never has tanween. Its own ending depends on its job. So when you see a noun without al before a noun with al, think idaafa.', 'No ال, no tanwīn → muḍāf'],
      ['Words that follow: an adjective copies its noun: the same case, the same al, the same gender. Fee baytin kabeerin. And a word joined by wa copies the word before it.', 'فِي بَيْتٍ كَبِيرٍ · ٱلسَّمَاوَاتِ وَٱلْأَرْضَ'],
      ['One exception to learn: some nouns never take tanween, and in jarr they take a fatha instead of a kasra. The patterns mafaa-il, mafaa-eel, fu-alaa, afilaa, af-al, and foreign or feminine names.', 'مِنْ مَسَاجِدَ · إِلَى إِبْرَاهِيمَ · مَعَ فَاطِمَةَ'],
      ['They return to the kasra when they have al, or are the first noun of an idaafa: fee al-masaajidi.', 'فِي ٱلْمَسَاجِدِ'],
    ],
    work: [
      { plain: 'خرجت من بيت كبير', voc: 'خَرَجْتُ مِنْ بَيْتٍ كَبِيرٍ', en: 'I came out of a big house.', how: 'Baytin after min is majroor. Kabeerin is its adjective, so it copies it: majroor, with tanween.' },
      { plain: 'صلى في مساجد كثيرة', voc: 'صَلَّى فِي مَسَاجِدَ كَثِيرَةٍ', en: 'He prayed in many mosques.', how: 'Masaajid is mafaa-il, which takes no tanween, and a fatha in jarr. Its adjective, katheeratin, has a normal kasra.' },
    ],
    drill: 'caseGen',
    qs: [
      { q: 'Read: باب المسجد', o: ['بَابُ ٱلْمَسْجِدِ', 'بَابٌ ٱلْمَسْجِدُ', 'ٱلْبَابُ ٱلْمَسْجِدِ'], a: 0 },
      { q: 'After a preposition, إِبْرَاهِيم is read…', o: ['إِلَى إِبْرَاهِيمَ', 'إِلَى إِبْرَاهِيمٍ', 'إِلَى إِبْرَاهِيمِ'], a: 0 },
      { q: 'An adjective copies its noun in…', o: ['case, al and gender', 'only the gender', 'nothing'], a: 0 },
    ],
  },
  {
    id: 'changers', part: 4, ar: 'كَانَ وَإِنَّ وَأَخَوَاتُهُمَا', en: 'Kāna, inna and their sisters',
    points: [
      ['Two families of words change a nominal sentence. Inna and her sisters make the first noun mansoob, and leave the khabar marfoo.', 'إِنَّ + manṣūb + marfūʿ'],
      ['They are inna, anna, kaanna, laakinna, layta, laalla. Inna allaaha ghafoorun raheem.', 'إِنَّ · أَنَّ · كَأَنَّ · لَٰكِنَّ · لَيْتَ · لَعَلَّ'],
      ['Kaana and her sisters do the opposite: the first noun stays marfoo, and the khabar becomes mansoob.', 'كَانَ + marfūʿ + manṣūb'],
      ['They are kaana, asbaha, amsaa, saara, laysa, maa zaala. Kaana allaahu aleeman hakeemaa.', 'كَانَ · أَصْبَحَ · أَمْسَى · صَارَ · لَيْسَ · مَا زَالَ'],
      ['So, whenever you see inna or kaana, stop and ask: which noun is the first, and which is the khabar.', 'إِنَّ ٱللَّهَ غَفُورٌ · كَانَ ٱللَّهُ غَفُورًا'],
    ],
    work: [
      { plain: 'إن العلم نور', voc: 'إِنَّ ٱلْعِلْمَ نُورٌ', en: 'Indeed knowledge is light.', how: 'Inna came in: al-ilma takes a fatha. Noorun, the khabar, stays raised.' },
      { plain: 'كان الجو باردا', voc: 'كَانَ ٱلْجَوُّ بَارِدًا', en: 'The weather was cold.', how: 'Kaana came in: al-jawwu stays raised, and baaridan, the khabar, takes the fatha with the alif.' },
    ],
    drill: 'caseAcc',
    qs: [
      { q: 'Read: إن الله غفور', o: ['إِنَّ ٱللَّهَ غَفُورٌ', 'إِنَّ ٱللَّهُ غَفُورًا', 'إِنْ ٱللَّهِ غَفُورٍ'], a: 0 },
      { q: 'Read: كان الله عليما', o: ['كَانَ ٱللَّهُ عَلِيمًا', 'كَانَ ٱللَّهَ عَلِيمٌ', 'كَانَ ٱللَّهِ عَلِيمًا'], a: 0 },
      { q: 'After لَعَلَّ, the first noun is…', o: ['manṣūb', 'marfūʿ', 'majrūr'], a: 0 },
    ],
  },
  {
    id: 'moods', part: 4, ar: 'إِعْرَابُ ٱلْفِعْلِ ٱلْمُضَارِعِ', en: 'The ending of the present verb',
    points: [
      ['The past verb is fixed: its end does not change for irab. The present verb changes. On its own it is marfoo, with a damma: yaktubu.', 'يَكْتُبُ'],
      ['After an, lan, kay, li meaning in order to, and hattaa, it becomes mansoob, with a fatha: lan yaktuba.', 'أَنْ · لَنْ · كَيْ · لِـ · حَتَّى → لَنْ يَكْتُبَ'],
      ['After lam, lammaa, laa that forbids, and li that commands, it becomes majzoom, with a sukoon: lam yaktub, laa taghdab.', 'لَمْ · لَمَّا · لَا ٱلنَّاهِيَة · لِـ ٱلْأَمْر → لَمْ يَكْتُبْ'],
      ['A conditional in, if, puts both verbs in jazm: in tadrus tanjah.', 'إِنْ تَدْرُسْ تَنْجَحْ'],
      ['The five verbs, the ones ending in oona, aani and eena, show raf with their noon. In nasb and jazm the noon drops: yaktuboona, lan yaktuboo, lam yaktuboo.', 'يَكْتُبُونَ · لَنْ يَكْتُبُوا · لَمْ يَكْتُبُوا'],
      ['A verb ending in a long vowel loses it in jazm: lam yad-u, lam yarmi, lam yas-a. And the hollow verb shortens: lam yaqul.', 'لَمْ يَدْعُ · لَمْ يَرْمِ · لَمْ يَسْعَ · لَمْ يَقُلْ'],
    ],
    work: [
      { plain: 'لا تغضب', voc: 'لَا تَغْضَبْ', en: 'Do not become angry.', how: 'This laa forbids, so the verb is majzoom: taghdab, with a sukoon.' },
      { plain: 'لن يدخلوا الجنة', voc: 'لَنْ يَدْخُلُوا ٱلْجَنَّةَ', en: 'They will not enter Paradise.', how: 'Lan makes the verb mansoob. It is one of the five verbs, so its noon drops: lan yadkhuloo.' },
    ],
    drill: 'mood',
    qs: [
      { q: 'Read: لم يكتب', o: ['لَمْ يَكْتُبْ', 'لَمْ يَكْتُبُ', 'لَمْ يَكْتُبَ'], a: 0 },
      { q: 'Read: لن يكتبوا', o: ['لَنْ يَكْتُبُوا', 'لَنْ يَكْتُبُونَ', 'لَنْ يَكْتُبُوْنَ'], a: 0 },
      { q: 'The present verb with no particle before it is…', o: ['marfūʿ', 'manṣūb', 'majzūm'], a: 0 },
      { q: 'Read: لم يقل', o: ['لَمْ يَقُلْ', 'لَمْ يَقُولْ', 'لَمْ يَقِلْ'], a: 0 },
    ],
  },

  // ─── Part 5 · the method ───
  {
    id: 'method', part: 5, ar: 'مَنْهَجُ ٱلْقِرَاءَةِ', en: 'The reader’s method, in six steps',
    points: [
      ['Now we put it all together. Here is the method, step by step, for any sentence without harakat.', 'Six steps'],
      ['One. Read the sentence through for its meaning. If a word is new, look it up. Hans Wehr and al-Mujam al-Waseet give the vowel of every verb.', '1 · Meaning first: look up new words'],
      ['Two. Mark the fixed words: the prepositions, pronouns, question words and particles. They are already read.', '2 · Fixed words: already read'],
      ['Three. Find the verbs. Is it past or present? Which form? Active or passive? Now vowel the inside of each verb.', '3 · Verbs: tense, form, voice'],
      ['Four. Vowel the inside of every noun from its pattern.', '4 · Nouns: the pattern'],
      ['Five. Give each word its job, and its ending: what came before it, a verb, a preposition, inna, kaana, lam or lan. Is it the first noun of an idaafa?', '5 · Each word’s job → its ending'],
      ['Six. Read the whole sentence aloud, joining the words. A joining alif is not said in the middle. When two sukoons meet, the first takes a kasra: lam yakuni alladheena. With min it takes a fatha, mina, and with hum and kum a damma: alaykumu as-siyaam.', '6 · Join: لَمْ يَكُنِ ٱلَّذِينَ · مِنَ ٱلْ… · عَلَيْكُمُ ٱلصِّيَامُ'],
      ['And when two readings are both possible in grammar, the meaning chooses. When you stop, stop on a sukoon.', 'Two readings? The meaning chooses.'],
    ],
    work: [
      { plain: 'من حسن إسلام المرء تركه ما لا يعنيه', voc: 'مِنْ حُسْنِ إِسْلَامِ ٱلْمَرْءِ تَرْكُهُ مَا لَا يَعْنِيهِ', en: 'Part of the excellence of a person’s Islam is his leaving what does not concern him.', how: 'Fixed words: min, maa, laa. After min, husni is majroor, and islaami and al-mar-i follow in idaafa. Tarkuhu is the mubtada coming late: raised. Yaneehi is a present verb with no particle: raised.' },
    ],
    drill: 'caseAll',
    qs: [
      { q: 'What is the first step?', o: ['Read for the meaning', 'Put the endings', 'Find the root of every word'], a: 0 },
      { q: 'Read: لم يكن الذين', o: ['لَمْ يَكُنِ ٱلَّذِينَ', 'لَمْ يَكُنْ ٱلَّذِينَ', 'لَمْ يَكُنَ ٱلَّذِينَ'], a: 0 },
      { q: 'Read: من الله', o: ['مِنَ ٱللَّهِ', 'مِنِ ٱللَّهِ', 'مَنِ ٱللَّهُ'], a: 0 },
    ],
  },
  {
    id: 'alone', part: 5, ar: 'ٱلْقِرَاءَةُ ٱلْمُسْتَقِلَّةُ', en: 'Reading on your own',
    points: [
      ['The last lesson is the one that never ends: reading. The rules become a habit only by reading every day.', 'Read every day'],
      ['In the reading room you will find ayaat of the Quran and hadith from the Forty of Imam an-Nawawi, without harakat.', 'ٱلْقُرْآنُ · ٱلْأَرْبَعُونَ ٱلنَّوَوِيَّةُ'],
      ['Read the line aloud first. Then show the endings only, and check yourself. Then show every haraka. Then listen.', 'Read → endings → all harakat → listen'],
      ['Begin with short lines. When you can read them without mistakes, take longer ones. Then a book you love, a little each day, with a teacher to check you when you can.', 'Short → long → a book, with a teacher'],
    ],
    qs: [
      { q: 'What turns the rules into a habit?', o: ['Reading every day', 'Learning the rules again', 'Reading only with harakat'], a: 0 },
    ],
    reading: true,
  },
];

// the practice kinds: what the Sheikh asks, and how the answers are named (src/lib/harakat/classroom.mjs draws them)
export const DRILLS = {
  twin: { title: 'Which reading?', ask: 'Look at the highlighted word. How is it read here?' },
  root: { title: 'Find the root', ask: 'Find the three root letters of the highlighted word.' },
  voice: { title: 'Active or passive?', ask: 'Is the highlighted verb done by someone, or done to something?' },
  prefix: { title: 'The first vowel', ask: 'Which vowel does the first letter of this present verb take?' },
  form: { title: 'Which pattern?', ask: 'Which pattern is the highlighted verb?' },
  noun: { title: 'What kind of noun?', ask: 'Is the highlighted word the doer, the done-to, or the action itself?' },
  plural: { title: 'Choose the reading', ask: 'Choose the right reading of the highlighted word.' },
  weak: { title: 'Choose the reading', ask: 'Choose the right reading of the highlighted verb.' },
  caseNom: { title: 'Which ending?', ask: 'What is the state of the highlighted word: marfoo, mansoob or majroor?' },
  caseAcc: { title: 'Which ending?', ask: 'What is the state of the highlighted word: marfoo, mansoob or majroor?' },
  caseGen: { title: 'Which ending?', ask: 'What is the state of the highlighted word: marfoo, mansoob or majroor?' },
  caseAll: { title: 'Which ending?', ask: 'What is the state of the highlighted word: marfoo, mansoob or majroor?' },
  mood: { title: 'Which ending?', ask: 'What is the state of the highlighted verb: marfoo, mansoob or majzoom?' },
};
export const CASES = { nom: 'Marfūʿ (raised)', acc: 'Manṣūb', gen: 'Majrūr' };
export const MOODS = { ind: 'Marfūʿ', subj: 'Manṣūb', jus: 'Majzūm' };
export const WHY = {
  prep: 'after a preposition', idafa: 'the second noun of an iḍāfah', adj: 'an adjective: it copies its noun',
  inna: 'after inna or a sister', object: 'the object of the verb', doer: 'the doer (fāʿil) after the verb', start: 'it starts the sentence',
};
export const VOICE = { act: 'Active: someone did it', pass: 'Passive: it was done' };
export const NOUNS = { act: 'The doer (ism fāʿil)', pass: 'The done-to (ism mafʿūl)', vn: 'The action itself (maṣdar)' };
export const PREFIX = { a: 'A fatḥah: يَـ تَـ نَـ أَـ', u: 'A ḍammah: يُـ تُـ نُـ أُـ' };
export const PREFIX_WHY = { pass: 'the passive', four: 'a four-letter root', II: 'form II: its past has four letters', III: 'form III: its past has four letters', IV: 'form IV: its past has four letters' };
export const FORM_PAT = {
  p: { I: 'فَعَلَ', II: 'فَعَّلَ', III: 'فَاعَلَ', IV: 'أَفْعَلَ', V: 'تَفَعَّلَ', VI: 'تَفَاعَلَ', VII: 'ٱنْفَعَلَ', VIII: 'ٱفْتَعَلَ', X: 'ٱسْتَفْعَلَ' },
  i: { I: 'يَفْعَلُ / يَفْعِلُ / يَفْعُلُ', II: 'يُفَعِّلُ', III: 'يُفَاعِلُ', IV: 'يُفْعِلُ', V: 'يَتَفَعَّلُ', VI: 'يَتَفَاعَلُ', VII: 'يَنْفَعِلُ', VIII: 'يَفْتَعِلُ', X: 'يَسْتَفْعِلُ' },
};
export const TWIN_WHY = { 'من': ['min: “from, of”', 'man: “who, whoever”'], 'إن': ['in: “if” or “not”, before a verb', 'inna: before a noun or pronoun'], 'أن': ['an: “to, that”, before a verb', 'anna: “that”, before a noun or pronoun'], 'لما': ['lammā: “when”, or “not yet”', 'li-mā: “for what”'] };
export const FORM_WHY = { I: 'no letters added to the root', II: 'the middle root letter doubled (a hidden shaddah)', III: 'an alif after the first root letter', IV: 'a hamzah before the root (ḍammah on the present prefix)', V: 'tāʾ before the root, middle letter doubled', VI: 'tāʾ before the root, alif after the first root letter', VII: 'nūn before the root', VIII: 'tāʾ after the first root letter', X: 'sīn and tāʾ before the root' };
export const TWIN_OPTS = { 'من': ['مِنْ', 'مَنْ'], 'إن': ['إِنْ', 'إِنَّ'], 'أن': ['أَنْ', 'أَنَّ'], 'لما': ['لَمَّا', 'لِمَا'] };

// prose to read alone: the Prophet's ﷺ words from an-Nawawī's Forty Hadith (the harakat checked by hand; at a joining,
// the connected reading is written, as it is said). notes: [word as written without harakat, why it is read so]
export const HADITH = [
  { n: 7, ar: 'ٱلدِّينُ ٱلنَّصِيحَةُ', en: 'The religion is sincere advice.', src: 'Muslim',
    notes: [['الدين', 'mubtadaʾ: marfūʿ'], ['النصيحة', 'khabar: marfūʿ']] },
  { n: 16, ar: 'لَا تَغْضَبْ', en: 'Do not become angry.', src: 'al-Bukhārī',
    notes: [['تغضب', 'after the lā that forbids: majzūm']] },
  { n: 13, ar: 'لَا يُؤْمِنُ أَحَدُكُمْ حَتَّى يُحِبَّ لِأَخِيهِ مَا يُحِبُّ لِنَفْسِهِ', en: 'None of you truly believes until he loves for his brother what he loves for himself.', src: 'al-Bukhārī and Muslim',
    notes: [['يؤمن', 'form IV (آمَنَ): yuʾminu, marfūʿ'], ['أحدكم', 'the doer: marfūʿ'], ['يحب', 'after ḥattā: manṣūb · form IV, so yu-'], ['لأخيه', 'one of the five nouns, majrūr: yāʾ'], ['يحب', 'no particle: marfūʿ']] },
  { n: 1, ar: 'إِنَّمَا ٱلْأَعْمَالُ بِٱلنِّيَّاتِ، وَإِنَّمَا لِكُلِّ ٱمْرِئٍ مَا نَوَى', en: 'Actions are only by intentions, and each person will have only what he intended.', src: 'al-Bukhārī and Muslim',
    notes: [['إنما', 'innamā: “only” — it does not make the noun manṣūb'], ['الأعمال', 'mubtadaʾ: marfūʿ · afʿāl plural'], ['بالنيات', 'after bi: majrūr'], ['امرئ', 'muḍāf ilayh after kull: majrūr'], ['نوى', 'past verb, alif maqṣūrah: nawā']] },
  { n: 12, ar: 'مِنْ حُسْنِ إِسْلَامِ ٱلْمَرْءِ تَرْكُهُ مَا لَا يَعْنِيهِ', en: 'Part of the excellence of a person’s Islam is his leaving what does not concern him.', src: 'at-Tirmidhī (ḥasan)',
    notes: [['حسن', 'after min: majrūr'], ['إسلام', 'iḍāfah: majrūr · maṣdar of form IV'], ['تركه', 'the mubtadaʾ coming late: marfūʿ'], ['يعنيه', 'no particle: marfūʿ']] },
  { n: 40, ar: 'كُنْ فِي ٱلدُّنْيَا كَأَنَّكَ غَرِيبٌ أَوْ عَابِرُ سَبِيلٍ', en: 'Be in this world as though you were a stranger, or a traveller passing through.', src: 'al-Bukhārī',
    notes: [['كن', 'a command from kāna (hollow): kun'], ['كأنك', 'ka-anna: its khabar غريب is marfūʿ'], ['عابر', 'joined by aw to غريب: marfūʿ · fāʿil pattern'], ['سبيل', 'iḍāfah: majrūr']] },
  { n: 15, ar: 'مَنْ كَانَ يُؤْمِنُ بِٱللَّهِ وَٱلْيَوْمِ ٱلْآخِرِ فَلْيَقُلْ خَيْرًا أَوْ لِيَصْمُتْ', en: 'Whoever believes in Allah and the Last Day, let him speak good or keep silent.', src: 'al-Bukhārī and Muslim',
    notes: [['من', 'whoever: man'], ['واليوم', 'joined to Allāh after bi: majrūr'], ['الآخر', 'adjective: majrūr'], ['فليقل', 'lām of command: majzūm, the hollow verb shortens'], ['خيرا', 'object: manṣūb'], ['ليصمت', 'lām of command: majzūm']] },
  { n: 18, ar: 'ٱتَّقِ ٱللَّهَ حَيْثُمَا كُنْتَ، وَأَتْبِعِ ٱلسَّيِّئَةَ ٱلْحَسَنَةَ تَمْحُهَا، وَخَالِقِ ٱلنَّاسَ بِخُلُقٍ حَسَنٍ', en: 'Have taqwā of Allah wherever you are, follow a bad deed with a good one and it will wipe it out, and treat people with good character.', src: 'at-Tirmidhī (ḥasan)',
    notes: [['اتق', 'command of form VIII (ittaqā): the yāʾ drops: ittaqi'], ['كنت', 'kunta: you were'], ['وأتبع', 'command of form IV: atbiʿ; a kasrah to meet the next sukūn'], ['السيئة', 'first object: manṣūb'], ['الحسنة', 'second object: manṣūb'], ['تمحها', 'answer to a command: majzūm, the wāw drops'], ['وخالق', 'command of form III'], ['بخلق', 'after bi: majrūr']] },
  { n: 9, ar: 'مَا نَهَيْتُكُمْ عَنْهُ فَٱجْتَنِبُوهُ، وَمَا أَمَرْتُكُمْ بِهِ فَأْتُوا مِنْهُ مَا ٱسْتَطَعْتُمْ', en: 'What I have forbidden you, avoid it; and what I have commanded you, do as much of it as you are able.', src: 'al-Bukhārī and Muslim',
    notes: [['نهيتكم', 'past verb + tu + kum: nahaytukum'], ['فاجتنبوه', 'command of form VIII: ijtanibūhu'], ['فأتوا', 'command of atā: fa-ʾtū'], ['استطعتم', 'form X, past: istaṭaʿtum']] },
];

// what the Sheikh says around the lessons
export const LINES = {
  welcome: 'Assalamu alaykum, and welcome. In this class you learn to read Arabic without harakat, the way the scholars read their books. What shall we do today?',
  syllabus: 'Here is the whole course, in five parts. We start at the beginning, or carry on where you stopped.',
  tryIt: 'Now you try. Read this line without the harakat, in your head or aloud. Then show the harakat.',
  shown: 'Here are the harakat. Did you read it the same way?',
  toPractice: 'Now let us practise on the Quran. These are real ayaat, without harakat.',
  practiceRight: 'Correct. Masha Allah.',
  practiceWrong: 'Not quite. Look at the word with its harakat.',
  quizStart: 'Well done. Now a few questions, to see what you have learnt.',
  right: 'Correct. Masha Allah.',
  wrong: 'Not quite. Look at the right answer.',
  passed: 'Masha Allah, you have passed this lesson. Let us move on to the next one.',
  retry: 'Let us go over this lesson once more, then try the questions again.',
  courseDone: 'Masha Allah, you have finished every lesson. Now take the final test, and keep reading every day.',
  finalStart: 'This is the final test. Questions and practice from every lesson.',
  finalPassed: 'Masha Allah, you have passed the final test. You have the keys now. Read a little every day, and read to a teacher when you can.',
  readingRoom: 'Welcome to the reading room. Choose a line, read it aloud, then check yourself.',
  readFirst: 'Read it aloud first. Then show the endings, and check yourself.',
  endings: 'Here are the endings. Were yours the same?',
  allShown: 'And here is every haraka.',
  yourTurn: 'I am listening. Read the line aloud.',
  followed: 'I followed every word. I cannot yet hear every haraka, so check yourself against the harakat and the reciter.',
  readAgain: 'I missed some words. Read the underlined words again, then listen to the reciter.',
  noListening: 'Listening is not available in this browser. Read aloud, then compare with the reciter.',
  heardNone: 'I did not hear you. Check the microphone, then try again.',
};

export const course = () => TOPICS;

// every sentence the Sheikh says here, for scripts/voice/narration-list.mjs
export function allLines() {
  const out = new Set(Object.values(LINES));
  for (const d of Object.values(DRILLS)) out.add(d.ask);
  for (const t of TOPICS) { for (const [say] of t.points) out.add(say); for (const w of t.work ?? []) out.add(w.how); }
  return [...out];
}
