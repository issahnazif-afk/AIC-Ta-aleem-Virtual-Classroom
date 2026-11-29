// Reading themes for the Qur'an page: the paper, the ink and the colours of the reading marks together,
// plain white or black only (no tinted papers), so the text is clear. The CSS for each theme is in aic.css
// (body[data-paper="…"]); this list feeds the picker and the colour key under the page.
// [key, name, paper, ink, what it is for, names of the marks: read, mistake, hint]
export const THEMES = [
  ['white', 'Light', '#FFFFFF', '#0A0A0A', 'Black text on a white page', ['Green', 'Red', 'Gold']],
  ['night', 'Dark', '#0A0A0A', '#EDEDED', 'White text on a black page, for evenings', ['Green', 'Red', 'Gold']],
  ['contrast', 'High contrast', '#FFFFFF', '#000000', 'Black on white with bolder letters, for low vision', ['Green', 'Red', 'Brown']],
];
export const THEME_KEYS = THEMES.map(([k]) => k);
