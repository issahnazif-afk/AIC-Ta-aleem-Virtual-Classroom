# Content licences and paid plans

Checked on 29 November 2026, before Ta'aleem added paid plans (Plus, Family, Masjid). This is research from the
sources' own published terms, not legal advice. Where a source publishes no terms, it says "not found".

## The rule that keeps Ta'aleem safe

**No Qur'an text, translation, tafsir or recitation is ever behind a payment.** Plans charge only for tools around
the content: planning, reports, dashboards, classes, certificates of completion. Every term we found allows that,
and several sources (the reciters via AlQuran.cloud, the Ibn ʿUthaymin Foundation) expect their content to stay free.

**Since 29 November 2026 (subscriptions planned for Levels 1 to 4 and the adults' study tools):** reading the mushaf,
listening, translation, tafsir and reciting to the Sheikh stay free for children and adults. But three paid tools play
reciters' audio inside them: the Hifz test (the Sheikh recites the opening ayah), the Tajweed classroom and the
Riwāyāt classroom (real ayahs by real reciters). Before switching the adults' subscriptions On, either get the
EveryAyah / mp3quran confirmations below, or let those tools play recitations only for ayahs the learner could also hear
for free in Listen (they can), and say so plainly.

## Source by source

| Source | Terms | Verdict | What Ta'aleem must do |
|---|---|---|---|
| Tanzil Quran text | tanzil.net/docs/text_license | OK, with conditions | Credit "Tanzil Project", link tanzil.net, never change the text, keep the notice in downloads (done on About & sources and in download/quran-uthmani.json) |
| Saheeh International (via AlQuran.cloud) | Print edition © Abul-Qasim Publishing House; republishing terms at quranenc.com/en/browse/english_saheeh | Needs permission as now sourced | **To do:** switch to the QuranEnc copy (v1.1.2). It is a newer edition with 2,000+ footnotes, so it needs a footnote display and the new wording checked. Or ask Al-Muntada Al-Islami (Quran@almontada.org) to confirm use of the current copy |
| AlQuran.cloud API | alquran.cloud/terms-and-conditions | API OK; it does not license the translations it serves | Credit translators by name (done) |
| EveryAyah recitations | not found (no terms; contact page missing) | Unclear | Keep free (done), credit reciters (done), ask (email below) |
| mp3quran.net recitations | mp3quran.net/eng/privacy ("Copyrights": copying and links allowed) | Probably OK | Credit (done); optional confirmation to mp3quran.net@gmail.com |
| Quran Foundation API (tafsir, word timings, word by word) | api-docs.quran.foundation/legal/developer-terms/ | OK for paid apps, with conditions | Credit QF (done). **Word timings are stored in the site, which the terms allow only through "Content Sync": apply for it** (email below). Live tafsir fetching is fine |
| Darussalam abridged Tafsir Ibn Kathir (English) | not found | Needs permission for paid use | Kept free and fetched live only, never stored (as now). Ask Darussalam before it ever appears in a paid feature |
| Tafsir Ibn ʿUthaymin (tafsir.app copy) | Foundation: printing allowed "for charitable distribution, not commercial" (2010 interview); tafsir.app terms not found | Needs permission; must stay free | Kept free, never in a plan (stated on About & sources). Ask the Foundation (email below) |
| QUL mushaf layout and tajweed data | qul.tarteel.ai/faq ("you can use QUL data in commercial projects", check each resource) | Unclear per dataset | Credit (done); ask in a GitHub issue on the QUL repository |
| KFGQPC fonts (Hafs and riwāyāt) | Usage rights quoted at phabricator.wikimedia.org/T301871 (free for personal and commercial use); the font's own notice forbids modifying it | Likely OK unmodified | Never modify, subset or sell the fonts. Confirm in writing (email below) |
| fawazahmed0 quran-api / hadith-api | Unlicense | Code OK; riwāyah texts' own terms not found | Credit KFGQPC as the text source (done) |
| Quranic Arabic Corpus 0.4 | corpus.quran.com (GNU GPL; "credit and link, no changes") | OK | Credit and link (done); keep the notice in any download |
| HisnLabs tajweed-v2, all-MiniLM-L6-v2, MediaPipe Face Landmarker | Apache 2.0 | OK | **Certificates must never rest on the tajweed model's scoring** (its card rules out grading or ijazah); the Plans page says certificates are completion records only |
| VoxCPM2 (the Sheikh's voice) | Apache 2.0 | OK | Label AI voices as computer-generated (done on About & sources) |
| OmniVoice | CC BY-NC (model weights) | Not for commercial use | Not used on the site (only in an earlier voice trial). Do not use it |
| Kokoro (storyteller voice) | Apache 2.0 | OK | — |
| Piper voice "ar_JO kareem" (Alif Ba clips) | not checked | Unclear | **To check:** the voice's dataset licence on its model card |
| OpenITI al-Bidaya wa'l-Nihaya | openiti.org (pre-1900 text, public domain) | OK | Cite doi:10.5281/zenodo.3082463 (done) |
| Amiri, Manrope, Lora, Geist, Noto Naskh | SIL OFL 1.1 | OK | Never sell the fonts on their own |

## Emails to send (drafts)

Send from the Ta'aleem / Ilm Atlantic Tech address. Keep the replies with this file.

**1. Ibn ʿUthaymin Charitable Foundation** (via binothaimeen.net contact page)

> Assalamu alaykum wa rahmatullah. Ta'aleem (taaleem.ca) is a Qur'an-learning website for children and adults in
> Canada. Since 2026 we have shown the Shaykh's Tafsir al-Qur'an al-Karim (as published on tafsir.app), word for word
> and with full credit, so that readers can study each passage beside the ayah. It is free to read and will never be
> part of a paid service; we are adding optional paid tools (study planners and class management) to cover our costs.
> We ask the Foundation's permission to continue showing the tafsir free of charge on this basis, and we will follow
> any conditions you set, or remove it if you prefer. Jazakum Allahu khayran.

**2. Quran Foundation** (developers@quran.com)

> Assalamu alaykum. Ta'aleem (taaleem.ca) uses the Quran Foundation API for Ibn Kathir's tafsir (fetched live) and
> for word timings of the Alafasy, Husary, Abdul Basit (Murattal) and Minshawy (Murattal) recitations, which light up
> each word as it is recited. We copied the timings into our site at build time. Having read the Developer Terms,
> we would like to apply for Content Sync access so we can keep this offline copy properly, and to confirm our
> attribution. Ta'aleem is free; optional paid plans (planners, dashboards, classes) never include Quran content.

**3. EveryAyah** (via the site; contact page missing, so also try its listed social or email links)

> Assalamu alaykum. Ta'aleem (taaleem.ca) streams ayah-by-ayah recitations from EveryAyah (Alafasy, Husary, Abdul Basit,
> Minshawy and three Warsh reciters), credited by name, free to every user. We are adding optional paid tools that do
> not include any recitation. Could you confirm this use is acceptable, and tell us any conditions or the rights holders
> we should also ask?

**4. King Fahd Glorious Qur'an Printing Complex** (via qurancomplex.gov.sa contact)

> We use the KFGQPC Uthmanic Hafs font (V22) and the riwāyāt fonts, unmodified and not sold, to display the Qur'an on
> taaleem.ca, a learning website with free reading and optional paid study tools. Please confirm this is permitted
> under your usage rights.

**5. QUL / Tarteel** (GitHub issue on the QUL repository)

> Ta'aleem (taaleem.ca) uses the QUL layout-qpc-v2-15 mushaf layout and tajweed data, credited to QUL. Optional paid
> plans will cover study tools, never the Qur'an pages themselves. Which licence applies to these two datasets?
