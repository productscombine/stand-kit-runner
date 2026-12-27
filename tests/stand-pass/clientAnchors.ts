// The client anchors of the stand walks (stand-walks-client-card-1912, epic client-card-0312): what the cli-*, bkg-* and
// p77 walks press and read on the client list, the client card, its edit form and the create wizard. ONE copy: the walks
// import it, and src/app/components/clients/standWalkAnchors.test.tsx finds every value below on the REAL screens in
// npm test, so a later rename of a screen turns that test red in the same PR instead of a stand walk weeks later.
// Plain values only: no imports and no side effects, the src test imports this file.

/** The search field of the client list (its placeholder): the anchor that the list opened (the main list has no heading). */
export const LIST_SEARCH = 'Имя, телефон, госномер';
/** The section buttons of the list, in their order; «Задачи» may carry its count in the name, so a walk matches the start. */
export const LIST_SECTIONS = ['Клиенты', 'Лиды', 'Задачи'] as const;
/** The add button of the list (the round «+»). */
export const LIST_ADD = 'Добавить клиента';
/** What the list search shows for a name no client has. */
export const LIST_NOTHING_FOUND = 'Ничего не найдено';
/** The heading /clients shows instead of the list to a seat with no clients right (clients.visibility none). */
export const LIST_NO_ACCESS = 'Нет доступа к клиентам';

/** The group of round actions on the read card (call, message, visit, order). */
export const CARD_ACTIONS = 'Действия с клиентом';
/** The card button that plans a visit (exact name). */
export const CARD_VISIT = 'Визит';
/** The card button that starts a new order of the client (exact name). */
export const CARD_ORDER = 'Заказ';
/** The history block title of the read card: exactly «История», no count (decided 22.12). */
export const CARD_HISTORY = /^История$/;
/** A planned visit on the read card: a row button «Визит d MMMM, HH:mm» (and its service hint after it). */
export const CARD_PLANNED_VISIT = /^Визит \d{1,2} [а-яё]+, \d{2}:\d{2}/;
/** The card of an id that does not exist. */
export const CARD_NOT_FOUND = 'Клиент не найден';
/** The ⋮ button of the read card, and its item that opens the edit form at ?edit=1. */
export const CARD_MENU = 'Меню';
export const CARD_MENU_EDIT = 'Изменить';
export const EDIT_QUERY = 'edit=1';

/** The edit form («Профиль клиента») and its surname field. */
export const FORM_HEADING = 'Профиль клиента';
export const FORM_SURNAME = '#lastName';
/** The back arrow of the form: «К карточке», or «Назад» when the form was opened with a return address. */
export const FORM_BACK = /^(К карточке|Назад)$/;

/** The create wizard: its route, the forward button, and the button of the last step that saves and opens a new order. */
export const WIZARD_ROUTE = '/clients/create';
export const WIZARD_NEXT = /Далее/;
export const WIZARD_CREATE_ORDER = 'Создать заказ';
/** The fields the p77 flow fills (placeholders): the phone and surname on «who», the car on «car». */
export const WIZARD_FIELDS = {
  phone: '+7 (900) 123-45-67',
  surname: 'Иванов',
  plate: 'А123ВВ77',
  year: '2020',
  brand: 'Toyota',
  model: 'Camry',
} as const;
/** One page of the wizard and the one anchor that shows it: a placeholder, a label or a text. */
export type WizardStep = { page: string; placeholder?: string; label?: string; text?: string };
/**
 * The pages of the create wizard in the order a person walks them. The first page is open on entry; «Далее» moves to the
 * next; the last one holds WIZARD_CREATE_ORDER.
 */
export const WIZARD_STEPS: readonly WizardStep[] = [
  { page: 'who', placeholder: '+7 (900) 123-45-67' },
  { page: 'car', placeholder: 'А123ВВ77' },
  { page: 'extras', label: 'Источник' },
  { page: 'contact', text: 'Предпочтительный способ связи' },
];

