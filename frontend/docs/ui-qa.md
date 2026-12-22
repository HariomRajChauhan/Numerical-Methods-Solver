# UI QA Tracker - Sidebar & Header

| ID | Description | State | Status | Test Name |
|---|---|---|---|---|
| hidden-content-leak | In hidden state expanded content rendered/squeezed into strip | hidden | fixed | sidebar-hidden-no-leak |
| squeezed-progress-card | Progress card text wraps one word per line when squeezed | hidden | fixed | sidebar-no-squeeze |
| vanished-chapter-names | Chapter names disappear/vanish when squeezed | hidden | fixed | sidebar-content-hidden |
| detached-82pct-badge | 82% badge detaches from card | hidden | fixed | sidebar-no-overlap |
| menu-tab-overlap | Menu tab overlaps sidebar content | hidden | fixed | menu-tab-no-overlap |
| hamburger-x-not-28 | Hamburger center x != 28 in some state | all | fixed | header-hamburger-center-x |
| duplicate-logos | Multiple logos shown | all | fixed | no-duplicate-logos |
| clipped-logo-borders | Logo/borders clipped at x=0 | expanded/rail | fixed | no-clipped-edges |
| duplicate-course-progress-label | "COURSE PROGRESS" shown twice | expanded | fixed | single-course-progress-label |
| horizontal-scrollbar | Horizontal scrollbar visible | all | fixed | no-horizontal-scrollbar |
| text-glyph-integral | Text-glyph "f" used for integral | rail | fixed | integral-svg-icon |
| stuck-gray-theme-button | Theme button shows stuck gray style | rail | fixed | theme-button-clean |
| home-active-state | Home not active on home route | rail | fixed | home-active-route |
| header-title-badge-gap | Header title/badge gap < 8px | header | fixed | header-title-badge-gap |
| sidebar-nav-not-scrollable | Navigation tree grew to content height (`2658px`) instead of scrolling inside the `704px`/`536px` sidebar, so long chapter lists were clipped | expanded | fixed | `desktop sidebar navigation scrolls at *` |
| sidebar-wheel-chains-page | Wheel over the nav scrolled the page by 600px instead of the chapter list | expanded | fixed | `desktop sidebar navigation scrolls at *` |
| sidebar-keyboard-no-scroll | PageDown/End could not scroll or reveal the end of the nav | expanded | fixed | `desktop sidebar navigation scrolls at *` |
| sidebar-active-route-not-revealed | Direct method URLs did not reveal the active chapter/method in a long nav | all | fixed | `active route is revealed in the nav exactly once` |
| mobile-drawer-nav-clipped | Drawer used a fixed viewport offset, so the nav was clipped and the page behind scrolled | drawer | fixed | `mobile drawer navigation scrolls with wheel and touch, page stays locked` |
