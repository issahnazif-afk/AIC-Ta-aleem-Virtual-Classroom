// The story books (series name to come): true stories of the Prophet ﷺ, his Companions and the righteous, as swipe-
// through picture books for ages 4–9. Every story is reviewed by Ustadh Issah before it goes live (review: the
// "Seerah Stories — Pilot" doc). Rules every page keeps:
//   · the Prophet ﷺ is never pictured in any way (no face, body, silhouette, hands or shadow): his pages show the place,
//     the light or the object only;
//   · Companions are shown only with their faces hidden (from behind, far away, hands only, or blurred);
//   · his words ﷺ appear only as the source reports them (ar) with a plain English meaning (en);
//   · the narrators are Ta'aleem's own characters: Grandpa Musa, Grandma Khadija, Ustadh Issah, Yusra (7) and Bilal (5).
//
// A story: { id, title, ar, series, ages, narrator, color, cover, pages, learn, quiz, sources, status }
//   a page: { text: [lines], ar?, en?, pic }   pic = the picture's description, for the illustrator (scripts/stories/)
//   status: 'review' until Ustadh Issah signs it off, then 'live'

// how each character is drawn, so they look the same on every page (Grandpa Musa as in Islamic Stories for Kids)
export const CAST = {
  musa: 'a white-bearded grandpa in a white kufi and white thobe',
  khadija: 'a grandma in a lavender hijab and round glasses',
  issah: 'a young teacher with a short black beard, white kufi and white thobe',
  yusra: 'a girl of 7 in a pink hijab',
  bilal: 'a little boy of 5 in a blue thobe and white kufi',
};

export const SERIES = {
  manners: 'Sunnah Manners',
  character: 'His Character ﷺ',
  companions: 'The Companions',
  righteous: 'Stories of the Righteous',
};

export const STORIES = [
  {
    id: 'the-boy-and-the-plate', title: 'The Boy and the Plate', ar: 'آدَابُ الطَّعَامِ', series: 'manners', ages: '4–7', narrator: 'musa', color: '#E9A23B', status: 'review',
    cover: { pic: 'a big round wooden dish of rice and dates on a woven mat in a warm Madinah courtyard, palm trees, golden afternoon light, no people' },
    pages: [
      { text: ['At dinner, Bilal’s hand flew all over the plate.', '“Bilal!” laughed Yusra. “That’s my rice!”'], pic: 'family dinner at home: {bilal} reaching across the table into the rice on his sister’s side, {yusra} laughing, {musa} smiling' },
      { text: ['Grandpa Musa smiled. “A long time ago, there was a boy whose hand flew around the dish too.”', '“Shall I tell you about him?”'], pic: '{musa} leaning in with a twinkle in his eye, telling a story to {yusra} and {bilal} at the dinner table, cosy warm lamp light' },
      { text: ['His name was Umar ibn Abi Salamah رضي الله عنه.', 'He was a young boy, and he lived in the care of the Prophet ﷺ in Madinah.'], pic: 'an ancient Arabian town of Madinah with simple mud-brick houses, palm-trunk roofs and tall date palms, soft morning light, no people' },
      { text: ['One day they sat down to eat from one big dish.', 'Umar was hungry, and his hand went here, and there, and everywhere!'], pic: 'top-down view of a round wooden dish of rice and dates on a woven mat, one tiny hand reaching in from the bottom edge, golden light' },
      { text: ['The Prophet ﷺ did not shout.', 'He said to him, kindly:'], pic: 'a big round wooden dish of food on a woven mat, bathed in soft warm golden light, peaceful, no people, no hands' },
      { text: [], ar: 'يَا غُلَامُ، سَمِّ اللهَ، وَكُلْ بِيَمِينِكَ، وَكُلْ مِمَّا يَلِيكَ', en: '“Young boy, say Bismillah, eat with your right hand, and eat from what is in front of you.”', pic: 'soft glowing light over a woven mat and a wooden dish, gentle golden sparkles in the air, calm and peaceful, no people' },
      { text: ['Umar listened.', 'He said Bismillah, and ate with his right hand, from the food near him.'], pic: 'top-down close-up of a round wooden dish of rice and dates, one tiny right hand taking food from the near edge' },
      { text: ['When Umar grew up, he said:', '“Ever since then, that is how I have eaten.”'], pic: 'back view of a man in old Arabian robes sitting on a mat eating from a dish, facing away toward date palms' },
      { text: ['Bilal looked at his hand.', '“Bismillah,” he said. Then he ate from his side of the plate, with his right hand.'], pic: '{bilal} eating neatly with his right hand from his own side of the plate, {yusra} smiling proudly at him, {musa} beaming' },
    ],
    learn: ['Say Bismillah.', 'Eat with your right hand.', 'Eat from what is in front of you.'],
    quiz: [
      { q: 'What do we say before we eat?', a: 'Bismillah', wrong: ['Alhamdulillah', 'Assalamu alaykum'] },
      { q: 'Which hand do we eat with?', a: 'The right hand', wrong: ['The left hand', 'Both hands'] },
    ],
    sources: ['Sahih al-Bukhari 5376, narrated by Umar ibn Abi Salamah رضي الله عنه', 'Sahih Muslim 2022a'],
  },
  {
    id: 'the-mother-bird', title: 'The Mother Bird', ar: 'الرَّحْمَةُ بِالْحَيَوَانِ', series: 'character', ages: '4–8', narrator: 'khadija', color: '#C0573E', status: 'review',
    cover: { pic: 'a small red bird with her two fluffy chicks in a desert bush, golden sunset sky, soft and tender, no people' },
    pages: [
      { text: ['Yusra found a baby bird under a tree.', '“Can I keep it, Grandma Khadija?”', 'Up on a branch, a bird was chirping and chirping.'], pic: '{yusra} kneeling on the grass in a garden looking at a tiny baby bird, a worried mother bird chirping on a branch above, {khadija} walking over' },
      { text: ['“Listen to her,” said Grandma Khadija. “That is its mother.”', '“Let me tell you what the Prophet ﷺ said about a mother bird just like her.”'], pic: '{khadija} kneeling beside {yusra} in the garden, pointing gently up at the mother bird on the branch' },
      { text: ['Long ago, the Prophet ﷺ was on a journey with his Companions.', 'He went a little way off, and the Companions waited.'], pic: 'wide desert trail with resting camels, tiny far-away travellers seen from behind, rocky hills, warm light' },
      { text: ['They saw a small red bird called a ḥummarah, with her two chicks.'], pic: 'a small red bird with her two fluffy chicks in a thorny desert bush, close-up, tender' },
      { text: ['The men picked up the two chicks.'], pic: 'two adult hands in old robe sleeves gently holding two fluffy baby birds, only the hands visible, desert background' },
      { text: ['The mother bird came back.', 'She flew over them, spreading and beating her wings.'], pic: 'a small red bird flying in circles in the desert sky, wings spread wide, flapping, distressed' },
      { text: ['The Prophet ﷺ came back and saw her. He said:'], pic: 'a wide desert sky with soft golden light breaking through the clouds over the trail, the small red bird in the sky, no people' },
      { text: [], ar: 'مَنْ فَجَعَ هَذِهِ بِوَلَدِهَا؟ رُدُّوا وَلَدَهَا إِلَيْهَا', en: '“Who has upset this bird by taking her little ones? Give them back to her.”', pic: 'a small red bird hovering in a glowing golden sky above a desert bush, calm light, no people' },
      { text: ['And the chicks went back to their mother.'], pic: 'a small red bird happily snuggling her two fluffy chicks in a nest in a desert bush, warm sunlight, joyful' },
      { text: ['Yusra gently put the baby bird back under the branch.', 'The mother flew straight to it.'], pic: '{yusra} stepping back with her hands together, smiling, as a mother bird flies down to her baby bird in the hedge, {khadija} watching proudly' },
    ],
    learn: ['Animals have feelings.', 'Be gentle with them.', 'Never take a baby from its mother.'],
    quiz: [
      { q: 'Why was the mother bird flying around?', a: 'Her chicks were taken', wrong: ['She was playing', 'She was hungry'] },
      { q: 'What did the Prophet ﷺ tell them to do?', a: 'Give the chicks back', wrong: ['Keep the chicks', 'Feed the chicks'] },
    ],
    sources: ['Sunan Abi Dawud 2675, narrated by Abdullah ibn Mas‘ud رضي الله عنه (sahih: al-Albani; hasan: al-Arna’ut)'],
  },
  {
    id: 'two-in-the-cave', title: 'Two in the Cave', ar: 'ثَانِيَ اثْنَيْنِ', series: 'companions', ages: '6–9', narrator: 'issah', color: '#3E6E8E', status: 'review',
    cover: { pic: 'the dark mouth of a cave high on a rocky desert mountain under a deep blue starry night sky, soft glow from inside, no people' },
    pages: [
      { text: ['A storm rattled the classroom windows.', 'Bilal covered his ears. “I’m scared, Ustadh Issah.”'], pic: 'a cosy weekend-school classroom with arched windows, rain and lightning outside, {bilal} at his desk covering his ears, other children at their desks' },
      { text: ['Ustadh Issah sat down beside him.', '“Shall I tell you about two friends who were hiding in a dark cave?”'], pic: '{issah} sitting down beside {bilal} in the classroom, children gathering round to listen, {yusra} listening too' },
      { text: ['In Makkah, many people were angry with the Prophet ﷺ', 'because he taught that there is only one God, Allah.'], pic: 'the ancient city of Makkah at night with the Kaaba in the distance, simple houses, mountains around, starry sky, no people close up' },
      { text: ['Allah allowed the Prophet ﷺ to leave Makkah and go to Madinah.', 'His best friend, Abu Bakr رضي الله عنه, went with him.'], pic: 'an empty rocky mountain path winding up under a starry night sky, moonlight, no people' },
      { text: ['They climbed a mountain and hid in a cave called Thawr.'], pic: 'the dark mouth of a cave on a rugged rocky mountain at night, stars above, no people' },
      { text: ['Men came looking for them.', 'They stood so close that Abu Bakr could see their feet.'], pic: 'view from inside a dark cave looking out at the cave mouth, several pairs of feet in old leather sandals standing just outside in the moonlight' },
      { text: ['Abu Bakr whispered:', '“If one of them looks down under his feet, he will see us!”'], pic: 'inside a dark cave looking out: a dark shadowy back view of a robed figure facing the moonlit cave mouth' },
      { text: ['The Prophet ﷺ answered:'], pic: 'the inside of a dark cave filled with a soft calm golden glow of light, peaceful, no people' },
      { text: [], ar: 'مَا ظَنُّكَ يَا أَبَا بَكْرٍ بِاثْنَيْنِ اللَّهُ ثَالِثُهُمَا', en: '“O Abu Bakr, what do you think of two, when Allah is the third with them?”', pic: 'a vast deep blue starry night sky over desert mountains, glowing and peaceful, no people' },
      { text: ['And he told him: “Do not be sad. Allah is with us.”', 'Allah put these words in the Qur’an.'], ar: 'لَا تَحْزَنْ إِنَّ اللَّهَ مَعَنَا', pic: 'a closed beautifully bound Quran resting on a carved wooden stand, soft light, nothing written visible' },
      { text: ['Allah sent down calm, and the men went away without seeing them.'], pic: 'footprints in the sand leading away from a rocky mountain at dawn, soft pink and gold sunrise, peaceful, no people' },
      { text: ['Bilal took his hands off his ears.', '“Allah is with us,” he whispered. The storm didn’t seem so loud anymore.'], pic: '{bilal} smiling calmly at his desk with his hands in his lap, {issah} smiling beside him, rain gentle on the window' },
    ],
    learn: ['When we are scared, Allah is with us.', 'A good friend stays with you in hard times.'],
    quiz: [
      { q: 'Who was with the Prophet ﷺ in the cave?', a: 'Abu Bakr رضي الله عنه', wrong: ['Bilal', 'Umar'] },
      { q: 'What did he tell Abu Bakr?', a: 'Do not be sad, Allah is with us', wrong: ['Run away', 'Let’s go home'] },
    ],
    sources: ['Qur’an, at-Tawbah 9:40', 'Sahih al-Bukhari 3653, from Abu Bakr رضي الله عنه through Anas'],
  },
  {
    id: 'the-boy-who-kept-his-promise', title: 'The Boy Who Kept His Promise', ar: 'الصِّدْقُ', series: 'righteous', ages: '5–9', narrator: 'khadija', color: '#5E8C3A', status: 'review',
    cover: { pic: 'a young boy in a simple old travelling coat walking with a camel caravan on a desert road toward a distant city at sunrise, hopeful' },
    pages: [
      { text: ['“Grandma Khadija, is it ever OK to tell a little lie?” asked Yusra.', 'Grandma Khadija put down her tea. “Let me tell you about a boy named Abd al-Qadir.”'], pic: '{khadija} and {yusra} sitting together on a cosy sofa at home, the grandmother putting down a cup of tea, the girl looking up curiously' },
      { text: ['Long ago, in a land called Jilan, a boy wanted to learn about Islam more than anything.', 'The best teachers were far away, in the great city of Baghdad.'], pic: 'a young boy in simple old clothes and a small turban standing on green hills looking at a long road into the distance, a village behind him' },
      { text: ['His mother sewed forty gold coins inside his coat, under the arm, so no one could see them.'], pic: 'a mother in a full modest hijab and long dress sewing gold coins into the lining of a small coat by lamplight, her son watching' },
      { text: ['She held his hands. “Promise me, my son, that you will always tell the truth, whatever happens.”', '“I promise,” said Abd al-Qadir.'], pic: 'a mother in a full modest hijab holding her young son’s hands at the doorway of their home at dawn, loving and tender' },
      { text: ['He joined a caravan of travellers going to Baghdad.'], pic: 'a camel caravan with travellers crossing a desert road, the young boy walking beside a camel, wide landscape' },
      { text: ['On the way, robbers jumped out!', 'They took everything from the travellers.'], pic: 'a band of robbers on horses surrounding a caravan in the desert, travellers handing over bags, drawn gently for young children, not frightening, no weapons' },
      { text: ['One robber looked at the boy. “You! Do you have anything?”', '“Yes,” said Abd al-Qadir. “I have forty gold coins sewn inside my coat.”'], pic: 'a rough-looking robber leaning down to ask the young boy a question, the boy standing straight and calm, not frightening' },
      { text: ['The robber laughed. He thought it was a joke.', 'He took the boy to their leader.'], pic: 'the robbers’ camp with tents in the desert, the robber leading the young boy toward a tall leader sitting by a fire' },
      { text: ['The leader cut open the coat, and there were the forty coins!', '“Why did you tell us?” he asked. “You could have kept them!”'], pic: 'the robber leader holding forty shining gold coins in his hands, looking amazed at the young boy' },
      { text: ['“I promised my mother I would always tell the truth,” said the boy.', '“I will not break my promise.”'], pic: 'close-up of the young boy’s calm, honest face, warm firelight' },
      { text: ['The leader was quiet. Then he began to cry.', '“You keep your promise to your mother. And I have been breaking my promise to Allah for years.”'], pic: 'the robber leader sitting with his head bowed, a tear on his cheek, the young boy standing beside him, quiet desert night' },
      { text: ['That day the leader gave everything back and repented to Allah. His men repented with him.', 'And the boy grew up to be a great scholar.'], pic: 'the robbers giving bags back to happy travellers at sunrise in the desert, the young boy smiling' },
      { text: ['Yusra thought for a long time.', '“So the truth isn’t little at all,” she said. Grandma Khadija smiled.'], pic: '{yusra} hugging {khadija} on the sofa at home, warm light' },
    ],
    learn: ['Tell the truth, even when it is hard.', 'Keep your promises.', 'Your honesty can help others become good.'],
    quiz: [
      { q: 'What did the boy promise his mother?', a: 'To always tell the truth', wrong: ['To come home soon', 'To keep the coins safe'] },
      { q: 'What did the leader do when he heard the boy?', a: 'He repented to Allah', wrong: ['He laughed', 'He ran away'] },
    ],
    sources: ['From the childhood of Shaykh Abd al-Qadir al-Jilani (d. 561 AH), as told in later biographies of him. Not a hadith.'],
  },
];

export const byId = (id) => STORIES.find((s) => s.id === id);
// the picture description with the characters written out
export const picText = (p) => p.replace(/\{(\w+)\}/g, (_, k) => CAST[k] ?? k);
