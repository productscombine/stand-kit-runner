import type { Page } from '@playwright/test';

/**
 * Прокликивает UI-логин с заданными email/password.
 *
 * Используется тестами которые проверяют сам UI-флоу логина (auth-login.spec.ts),
 * а также как setup для тестов которые требуют залогиненного состояния (CRUD-тесты).
 *
 * После успеха страница НЕ на /login и Supabase сессия лежит в IndexedDB
 * под ключом 'carbase-auth' (см. src/app/lib/supabaseClient.ts).
 */
export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  // Первый заход тянет бандл целиком (стенд без прогретого кэша, реальная сеть) — дефолтных
  // 30 секунд на goto и 10 на действие не хватало, и падал не сценарий, а загрузка: тесты
  // ложились на `fill('Логин')` ещё до единой проверки продукта (наблюдалось 09.08 на
  // smoke, боксах и клиентах подряд).
  await page.goto('/login', { timeout: 60_000 });

  // Label'ы в src/app/components/auth/Login.tsx не имеют htmlFor/id —
  // getByLabel не сработает. Используем placeholder (уникальные на странице).
  const loginField = page.getByPlaceholder('Логин');
  await loginField.waitFor({ state: 'visible', timeout: 45_000 });
  await loginField.fill(email);
  await page.getByPlaceholder('Пароль').fill(password);

  // READY-GATE (2026-07-21): подписки ДО клика «Войти» — ловим будущие ответы
  // инициализации сессии. Прежний вариант ждал баннер «Обновляем данные…» скрытым,
  // но отсутствие ЕЩЁ НЕ ПОКАЗАННОГО баннера тоже «hidden» — тест мчался дальше на
  // пустом сторе (категория без цепочки стадий, addX бросал 'No current studio').
  // Ждём именно УСПЕШНЫЕ ответы: первый запрос после логина может оборваться сетью
  // (наблюдалось в трейсе: status -1 «Failed to fetch», ретрай через секунды — 200).
  const studioResolved = page.waitForResponse(
    (r) => r.url().includes('/api/v1/studio/me') && r.ok(),
    { timeout: 60_000 },
  );
  const pullDone = page.waitForResponse(
    (r) => r.url().includes('/api/v1/sync/pull') && r.ok(),
    { timeout: 60_000 },
  );

  await page.getByRole('button', { name: 'Войти' }).click();

  // После login — редирект на /clients или /settings (зависит от наличия
  // companySettings.companyName). Главное — что не /login.
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 });

  // Стор готов: студия резолвнута и первый полный pull доехал. Без этого CRUD сразу
  // после логина попадает на пустой стор (см. READY-GATE в CategorySettings).
  await studioResolved;
  await pullDone;
}
