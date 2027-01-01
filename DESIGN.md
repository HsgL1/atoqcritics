---
version: alpha
name: AToQcritics
description: Чёрная мятая бумага, радужная плёнка и кислотный ценник. Тёмный сайт, где друзья оценивают игры.
colors:
  primary: "#DDF505"
  primary-hover: "#E8FB4A"
  on-primary: "#0E1009"
  neutral: "#F0F1EC"
  background: "#151515"
  surface: "#1D1D1D"
  surface-raised: "#262626"
  outline: "#3A3A38"
  outline-strong: "#787875"
  on-surface: "#F0F1EC"
  on-surface-soft: "#D2D2CC"
  on-surface-muted: "#A7A7A2"
  paper: "#BABAB6"
  on-paper: "#11100F"
  glass:
    fill: "rgba(29, 29, 29, 0.78)"
    fill-solid: "#1D1D1D"
    edge: "rgba(240, 241, 236, 0.16)"
    highlight: "rgba(240, 241, 236, 0.24)"
    scrim: "rgba(10, 10, 9, 0.72)"
  film:
    green: "#7BD63C"
    mint: "#7FD9A6"
    pearl: "#F3DCE4"
    pink: "#F08CB4"
    violet: "#A58BF0"
  score:
    masterpiece: "#DDF505"
    great: "#7FD9A6"
    okay: "#F0B94A"
    weak: "#F2707F"
  error: "#F2707F"
  on-error: "#11100F"
  steam: "#1B2838"
  on-steam: "#FFFFFF"
typography:
  display:
    fontFamily: Montserrat
    fontSize: 56px
    fontWeight: 900
    lineHeight: 1
    letterSpacing: -0.03em
  headline-lg:
    fontFamily: Montserrat
    fontSize: 36px
    fontWeight: 900
    lineHeight: 1.08
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Montserrat
    fontSize: 24px
    fontWeight: 900
    lineHeight: 1.15
    letterSpacing: -0.01em
  title:
    fontFamily: Onest
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.3
  body-lg:
    fontFamily: Onest
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.6
  body-md:
    fontFamily: Onest
    fontSize: 15px
    fontWeight: 400
    lineHeight: 1.55
  label-md:
    fontFamily: Onest
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.2
  label-sm:
    fontFamily: Onest
    fontSize: 12px
    fontWeight: 600
    lineHeight: 1.3
  score-lg:
    fontFamily: Montserrat
    fontSize: 48px
    fontWeight: 900
    lineHeight: 1
    letterSpacing: -0.04em
  score-md:
    fontFamily: Montserrat
    fontSize: 22px
    fontWeight: 900
    lineHeight: 1
    letterSpacing: -0.02em
  sm:
    display:
      fontFamily: Montserrat
      fontSize: 36px
      fontWeight: 900
      lineHeight: 1.05
      letterSpacing: -0.02em
    headline-lg:
      fontFamily: Montserrat
      fontSize: 28px
      fontWeight: 900
      lineHeight: 1.1
      letterSpacing: -0.02em
rounded:
  none: 0px
  sm: 4px
  md: 10px
  lg: 20px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 40px
  section: 72px
  gutter: 24px
  margin: 32px
  container: 1152px
  touch: 44px
  mobile:
    section: 48px
    gutter: 12px
    margin: 16px
motion:
  state-change:
    duration: 120ms
    delay: 0ms
    timingFunction: ease-out
  film-shift:
    duration: 600ms
    delay: 0ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  tag-slap:
    duration: 320ms
    delay: 0ms
    timingFunction: cubic-bezier(0.34, 1.4, 0.64, 1)
  view-enter:
    duration: 240ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 280ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 160ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
components:
  page:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-md}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    padding: 12px 18px
    height: "{spacing.touch}"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
    textColor: "{colors.on-primary}"
  button-secondary:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.on-surface}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    padding: 12px 18px
    height: "{spacing.touch}"
  button-danger:
    backgroundColor: "{colors.error}"
    textColor: "{colors.on-error}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: "{spacing.touch}"
  button-steam:
    backgroundColor: "{colors.steam}"
    textColor: "{colors.on-steam}"
    typography: "{typography.label-md}"
    rounded: "{rounded.md}"
    height: "{spacing.touch}"
  nav-bar:
    backgroundColor: "{colors.glass.fill}"
    textColor: "{colors.on-surface-soft}"
    typography: "{typography.label-md}"
    rounded: "{rounded.lg}"
  nav-item-active:
    textColor: "{colors.neutral}"
    typography: "{typography.label-md}"
  modal:
    backgroundColor: "{colors.glass.fill}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.lg}"
    padding: "{spacing.lg}"
  game-card:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface}"
    typography: "{typography.title}"
    rounded: "{rounded.sm}"
  game-card-meta:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.label-sm}"
  score-tag-masterpiece:
    backgroundColor: "{colors.score.masterpiece}"
    textColor: "{colors.on-primary}"
    typography: "{typography.score-md}"
  score-tag-great:
    backgroundColor: "{colors.score.great}"
    textColor: "{colors.on-primary}"
    typography: "{typography.score-md}"
  score-tag-okay:
    backgroundColor: "{colors.score.okay}"
    textColor: "{colors.on-primary}"
    typography: "{typography.score-md}"
  score-tag-weak:
    backgroundColor: "{colors.score.weak}"
    textColor: "{colors.on-primary}"
    typography: "{typography.score-md}"
  input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    typography: "{typography.body-lg}"
    rounded: "{rounded.md}"
    height: "{spacing.touch}"
  filter:
    backgroundColor: "{colors.background}"
    textColor: "{colors.on-surface-muted}"
    typography: "{typography.label-md}"
    height: "{spacing.touch}"
  filter-active:
    backgroundColor: "{colors.neutral}"
    textColor: "{colors.on-paper}"
    typography: "{typography.label-md}"
    rounded: "{rounded.sm}"
  paper-scrap:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.on-paper}"
    typography: "{typography.label-sm}"
    rounded: "{rounded.none}"
---

# AToQcritics

## Overview

Сайт, где компания друзей оценивает игры из своей библиотеки Steam. Визуально это обложка с лого AToQ (`@public/logo.jpg`): чёрная мятая бумага, рваные края, обрывки газет, наклонные буквы с радужной плёнкой и кислотный ценник.

Характер дерзкий, свой, немного уличный. При этом читать и искать должно быть легко: декор живёт по краям, а содержимое лежит на спокойном фоне.

У каждого материала из лого одна работа:

| Материал | Где живёт | Что значит |
|---|---|---|
| Чёрная бумага | Фон страницы | Тишина, на ней всё лежит |
| Радужная плёнка | Лого, одна главная вещь на экране, активная вкладка | «Смотри сюда» |
| Кислотный ценник | Итоговая оценка и главная кнопка | Балл или действие |
| Рваная бумага | Граница между крупными разделами | Начался другой раздел |
| Liquid Glass | Меню, окна, выпадашки | Лежит поверх страницы |

Этот файл задаёт токены, цвета и типографику. Если скилл или шаблон предлагает другие, прав этот файл.

## Colors

Цвета сняты с лого. Чёрный здесь нейтральный, без синевы.

- **Primary, лайм с ценника (#DDF505):** главная кнопка экрана и оценка «Шедевр». Для ссылок, рамок, иконок и фона его не брать.
- **Neutral, кость (#F0F1EC):** основной текст и выбранный фильтр. Чистый белый не используем.
- **Background (#151515), Surface (#1D1D1D), Surface raised (#262626):** бумага, поле ввода, вторичная кнопка.
- **On-surface-soft (#D2D2CC):** второстепенный текст на стекле.
- **On-surface-muted (#A7A7A2):** второстепенный текст только на сплошном фоне. На стекле его не хватает.
- **Outline (#3A3A38):** тонкие разделители. **Outline strong (#787875):** рамка поля ввода и всего, что нужно найти глазами.
- **Paper (#BABAB6):** газетные обрывки и рваные края.
- **Steam (#1B2838):** только кнопка входа через Steam.

**Плёнка (`film`)** это градиент, а не набор акцентов. Поодиночке её цвета для интерфейса не брать, текст поверх неё не писать.

```css
--film: linear-gradient(105deg, #7BD63C 0%, #7FD9A6 24%, #F3DCE4 46%, #F08CB4 66%, #A58BF0 84%, #7FD9A6 100%);
```

**Оценки** сохраняют нынешние пороги. Рядом с цветом всегда есть число, а где есть место, и слово.

| Балл | Слово | Токен |
|---|---|---|
| 90–100 | Шедевр | `score.masterpiece` |
| 75–89 | Отлично | `score.great` |
| 55–74 | Неплохо | `score.okay` |
| 0–54 | Слабо | `score.weak` |

Пять критериев (геймплей, визуал, нарратив, аудио, эмоции) рисуются одним цветом `neutral`. Их различает подпись, а не пять разных красок.

## Typography

**Montserrat Black Italic** для заголовков и баллов: из проверенных шрифтов с кириллицей он ближе всего к буквам лого. **Onest** для всего остального: ровный, хорошо читается мелко. Оба есть в Google Fonts, с русскими и казахскими буквами.

- `display`, `headline-*` и `score-*` всегда с `font-style: italic`. В токенах формата такого поля нет, поэтому правило записано здесь.
- `display` один на экран. Название игры в карточке набирается `title`, без наклона: длинные названия так читаются легче.
- На экранах уже 640px `display` и `headline-lg` берут размеры из группы `sm`.
- Мельче 12px текста нет. Нынешние 9, 10 и 11px переходят на `label-sm`.
- Баллы, часы и счётчики набираются с `font-variant-numeric: tabular-nums`.
- Капс только в газетных обрывках, и только коротко.
- Текст обзора не шире 68 знаков в строке.
- Запасные шрифты: `Montserrat, "Arial Black", sans-serif` и `Onest, system-ui, sans-serif`.

## Layout

Контейнер до 1152px, поля 32px, на телефоне 16px. Отступы только из шкалы 4, 8, 16, 24, 40, 72. Внутри группы 8–16px, между группами 40px, между разделами 72px (48px на телефоне). Группы разделяет воздух, рамка вокруг каждой не нужна.

Вкладок пять: Главная, Лента, Игры, Календарь, Профиль. У каждой своя раскладка, чтобы экраны не повторяли друг друга:

- **Главная:** одна крупная вещь сверху, ниже разделы разного ритма.
- **Лента:** одна колонка для чтения, каждый обзор на своей плашке: слева обложка вплотную к краю, в середине слова, справа критерии. Это единственная вкладка, где содержимое лежит на плашках.
- **Игры:** плотная сетка обложек, фильтры одной строкой сверху.
- **Календарь:** ближайшая игра с отрывным листком сверху, ниже лента по месяцам, где громче всего число. Сбоку сетка месяца, на узком экране она за кнопкой. Игра крупная, день рождения тише, встреча просто строкой. Неточная дата стоит без числа и отдельно от дней.
- **Профиль:** человек и его вкус сверху, ниже списки строками.

На первом экране одно главное действие. Второстепенные фильтры и настройки спрятаны за одну кнопку. Горизонтально страница не скроллится, скроллиться вбок могут только явные ленты внутри неё. Всё, что нажимается, не меньше 44×44px.

## Elevation & Depth

Уровней три:

1. **Бумага.** Фон с едва заметной фактурой, непрозрачность фактуры до 6%. Теней нет.
2. **Содержимое.** Обложки и текст лежат прямо на бумаге, без стекла и тени.
3. **Стекло.** Верхнее меню, нижнее меню на телефоне, окна, выпадашки, уведомления.

```css
background: rgba(29, 29, 29, 0.78);
backdrop-filter: blur(24px) saturate(160%);
border: 1px solid rgba(240, 241, 236, 0.16);
box-shadow: inset 0 1px 0 rgba(240, 241, 236, 0.24), 0 20px 48px rgba(0, 0, 0, 0.5);
```

- Стекло на стекло не класть. Внутри окна блоки разделяются отступом или линией.
- Плотность 0.78 не снижать: она держит текст читаемым даже над светлой обложкой.
- Прямо на стекле пишем только цветами `on-surface` и `on-surface-soft`. Приглушённый и цветной текст, включая ошибки, кладём на сплошной `surface`.
- За окном лежит `glass.scrim`.
- Без поддержки `backdrop-filter` и при `prefers-reduced-transparency` фон становится `glass.fill-solid`.

## Shapes

Форма говорит, что это за вещь, поэтому одинаковых скруглений на всём подряд нет.

- **Обложки, выбранный фильтр:** 4px, почти острые, как вырезка.
- **Кнопки и поля:** 10px.
- **Стекло:** 20px.
- **Лого:** в меню 10px, крупное на входе и загрузке 20px. В картинке для установленного приложения (`icon-512-maskable-v2.png`) лого со своим скруглением целиком стоит внутри средних двух третей, вокруг фон `#151515`: Android показывает только их. При замене картинки меняй и имя файла, иначе телефоны не заметят.
- **Полный круг:** аватарки и точка-счётчик. Кнопки, метки и вкладки таблетками не делаем.
- **Ценник оценки:** силуэт с лого, с волнистыми боками, наклон −6°. На экране с сеткой наклон у всех одинаковый.
- **Рваный край:** SVG-маска, не больше двух на экран, только между крупными разделами.

## Motion & Micro-interaction

Движение отвечает на действие. Само по себе ничего не крутится, кроме загрузки.

- **film-shift:** плёнка сдвигается при наведении на главную вещь и при смене вкладки.
- **tag-slap:** ценник прилетает с масштаба 1.25 и садится под своим углом. Один раз, когда оценку поставили или открыли обзор. В сетке игр не играет.
- **view-enter:** новая вкладка проявляется со сдвигом 8px, целиком. Карточки по одной не выезжают.
- **surface-enter / surface-exit:** окна и выпадашки. Закрываются быстрее, чем открываются.
- **state-change:** наведение, нажатие, фокус.

Анимируем `transform` и `opacity`. Для плёнки двигаем слой с градиентом внутри маски. При `prefers-reduced-motion: reduce` сдвигов и масштаба нет, остаётся смена прозрачности до 120ms.

## Voice & Content Strategy

- **Тон:** свой, короткий, с юмором там, где ничего не сломалось. В ошибках без шуток.
- **Регистр:** как в обычном предложении: «Новый обзор», а не «Новый Обзор».
- **Слова:** «обзор», «оценка», «игра», «Хочу поиграть», «Играю». Одна вещь называется одинаково везде.
- **Кнопки:** говорят, что будет: «Опубликовать», «Войти через Steam».
- **Пусто:** что здесь появится и кнопка, чтобы это сделать.
- **Ошибка:** что не вышло и что нажать дальше.
- **Числа:** балл из 100 без дробей, время как сейчас: «3 ч назад».

## Components

- **Главная кнопка:** лайм без градиента и свечения, одна на экран. Нажатие: масштаб 0.97.
- **Вторичная кнопка:** `surface-raised`, без рамки.
- **Меню:** одна стеклянная полоса. Вкладки просто текстом, у активной полоска плёнки снизу. Отдельных таблеток вокруг каждой вкладки нет. На телефоне все пять вкладок снизу, иконка и подпись 12px, а вверху остаются лого, колокольчик и «Новый обзор». Уведомления открываются под верхним меню.
- **Карточка игры:** обложка, название, одна строка мелких данных. Ценник сидит на углу обложки. Рамки, стекла и подложки нет. При наведении обложка приподнимается на 4px. Остальное видно внутри игры.
- **Ценник:** балл набран `score-md`, в открытом обзоре `score-lg`. Цвет по таблице оценок. Если оценки нет, нет и ценника.
- **Обзор в ленте:** плашка `surface-raised` со скруглением 4px, между плашками 24px. Сначала игра и ценник, потом автор одной строкой, потом текст. Реакции и комментарии одной тихой строкой снизу. На телефоне ценник сидит на углу обложки, как в «Играх». Вторичная кнопка на плашке берёт фон `outline`.
- **Критерии в ленте:** слово `body-lg`, балл `score-md`, полоса 8px: дорожка `outline`, заполнение `neutral`. Уже 1024px каждый критерий это одна строка: слово, полоса, балл.
- **Отметка «Жду»:** пока не нажата, это вторичная кнопка с плюсом. Нажатая теряет подложку и получает галочку.
- **Отрывной листок:** газетный обрывок с числом у ближайшей игры, один на экран. Дата рядом повторена текстом.
- **Сетка месяца:** отметки различает форма, а не цвет: игра залита костью, день рождения обведён кругом, встреча отмечена точкой.
- **Критики:** Metacritic и OpenCritic строкой «название и число», цветом `on-surface-soft`. Они не спорят с оценкой друзей.
- **Фильтры:** текст в строку, выбранный залит костью.
- **Поля:** `surface` с рамкой `outline-strong`. Подпись всегда над полем. Ошибка текстом под полем, в окне на сплошной плашке `surface`.
- **Ползунки оценок:** дорожка `outline-strong`, заполнение и ручка `neutral`.
- **Фокус:** обводка 2px `neutral` с отступом 2px. На светлых заливках та же обводка, отступ отделяет её от кнопки.
- **Недоступно:** прозрачность 0.45 и `cursor: not-allowed`.
- **Загрузка:** ровные плашки `surface` на месте будущего содержимого.

## Do's and Don'ts

- Do: оставлять на экране одну вещь с плёнкой и одну лаймовую кнопку. Ценники в счёт не идут.
- Do: разделять группы воздухом, потом линией, и только потом подложкой. Обзоры в ленте уже на подложке: линии не хватило, они сливались.
- Do: держать контраст текста не ниже 4.5:1, рамок полей и иконок не ниже 3:1.
- Do: проверять экраны на 360px, 768px и 1280px.
- Don't: делать стеклянными карточки, метки и кнопки внутри страницы.
- Don't: ставить цветные размытые пятна на фон и свечение под кнопки.
- Don't: собирать экран из одинаковых скруглённых прямоугольников.
- Don't: класть газету и рваные края под текст, который надо читать.
- Don't: добавлять новый цвет, размер или скругление мимо этого файла. Сначала правим файл.

## Implementation Boundaries

- Меняется только внешний вид. Архитектура и бизнес-логика остаются как есть.
- Все существующие компоненты, пропсы и обработчики сохраняются. В этом коде это ещё и `id`, `data-*` и классы, за которые цепляются скрипты.
- Hallmark отвечает за композицию разделов, визуальную иерархию и финальный прогон через quality gates / sloplint. Токены, цвета и шрифты он не меняет.
