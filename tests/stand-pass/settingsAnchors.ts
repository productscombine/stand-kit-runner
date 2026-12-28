// The settings anchors of the stand walks (cloud-walk-state-anchors-2512): what set-ins, set-ins-tpl and set-imp-cli read on the
// inspection hub, the template list and the import preview. ONE copy, the device of clientAnchors.ts: the walks import it, and
// src/app/components/settings/standWalkAnchors.test.tsx finds every value below on the REAL screens in npm test. The app
// prints a count as «Label: N» (src/app/lib/countLabel.ts); three walks still looked for «N label».
// Plain values only: no imports and no side effects, the src test imports this file.

/** The inspection hub: its heading, its two rows and the count each row carries. */
export const HUB_HEADING = 'Осмотр';
export const HUB_TEMPLATES = 'Чек-листы осмотра';
export const HUB_DAMAGES = 'Типы повреждений';
/** The visible templates, then the hidden ones when there are any. */
export const HUB_TEMPLATES_COUNT = /Шаблонов: (\d+)(?:, скрыто: (\d+))?(?!\d)/;
export const HUB_DAMAGES_COUNT = /Типов: (\d+)(?!\d)/;

/** The template list: its heading, the add button, the points of a row, the tag of a hidden one and the menu of a row. */
export const TPL_HEADING = 'Чек-листы осмотра';
export const TPL_ADD = 'Добавить чек-лист';
export const tplPoints = (n: number): string => `Пунктов: ${n}`;
export const TPL_HIDDEN_TAG = 'скрыт';
export const TPL_MENU = 'Действия';
export const TPL_HIDE = 'Скрыть';
export const TPL_SHOW = 'Показать';
export const TPL_DELETE = 'Удалить';
export const TPL_DELETE_ASK = 'Удалить чек-лист?';

/** The preview of the client import: the three counters, the cars of a row, the button with its count, the note on doubles. */
export const IMP_NEW = 'новых';
export const IMP_DUP = 'уже есть';
export const IMP_BAD = 'с ошибкой';
export const impCars = (n: number): string => `авто: ${n}`;
export const impButton = (n: number): string => `Импортировать ${n}`;
export const IMP_DUPS_NOTE = 'Дубли по телефону пропускаем';
