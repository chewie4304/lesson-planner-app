# Changelog

All notable changes to the **Lesson Planner** web app will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [2.1.15] - 2026-12-18

### Added
- **Reusable Lesson Standards**: Maintain one grade-independent standard per lesson title, with a choice to update the standard or save a one-time plan.
- **Weekly Learning Objectives**: Generate a copy-ready objectives summary for the displayed school week.
- **Lesson Search and Split Scheduling**: Search prior lessons by title and schedule lessons across separate plans.

### Improved
- **Time Entry**: Added explicit AM/PM controls, school-hours defaults, and compact time entry such as `945` for 9:45.

## [2.1.14] - 2026-12-07

### Added
- **Cross-Device Lesson Updates**: Subscribe to Supabase Realtime and refresh lesson data without reloading the page. The `lessons` table must be enabled in the `supabase_realtime` publication.

## [2.1.13] - 2026-12-06

### Improved
- **Grade/Student Management**: Rename saved grades and students, and move lessons to General when deleting an entry.
- **Grade/Student Dropdown Layout**: Keep the selector and management control visible with long grade names.

### Fixed
- **Grade/Student Manager Actions**: Corrected delegated button action lookup so Rename, Save, Cancel, and Delete respond to clicks.
- **Legacy Grade Cleanup**: Deleting an entry now updates matching names and legacy IDs in saved lessons, and verifies the database updates before removing the option.

## [2.1.12] - 2026-12-01

### Added
- **Bulk Section Clearing**: In the lesson editor, select items to remove or clear all objectives, assessments, materials and links, or procedure steps.
- **Grade/Student Management**: Add and manage local grade/student names and colors. Grade names are stored with lessons, and names already used in lessons are discovered on each browser.
- **Outside-Hours Warning**: The editor warns when a lesson is scheduled outside school hours, with an option to schedule it anyway.

### Improved
- **Bulk Clear Selection Layout**: Items and checkboxes now appear in aligned, single-column lists.
- **Bulk Clearing**: Clear selected items or all items without a separate confirmation; save the lesson to keep the changes.
- **Lesson Editor Position**: The editor and procedure list return to the top when opening or switching lessons.
- **Lesson Reordering**: Improved same-time lesson reorder controls and local calendar updates.

### Fixed
- **Grade Data Safety**: Loading lessons no longer rewrites their grades using browser-local identifiers.

## [2.1.11] - 2026-10-27

### Improved
- **Daily Assignments Grid Layout**: Expanded the grid to three columns on desktop so all of a day's assignments typically fit without scrolling.
- **Grade Color-Coding in Assignments Grid**: The grade/student badge on each Daily Assignments card now uses the same color as the lesson's events on the calendar.
- **Larger Assignments Window**: Enlarged the Daily Assignments modal to nearly fill the screen (99vw × 98vh) to further reduce scrolling.

## [2.1.10] - 2026-10-18

### Fixed
- **Calendar Text Wrapping**: Lessons in the same timeslot now display side by side instead of overlapping, so each lesson's text wraps within its own visible box rather than running behind the next lesson.

## [2.1.9] - 2026-10-18

### Fixed
- **Same-Timeslot Reordering on Calendar**: Dragging a lesson left/right among lessons in the same timeslot now reorders them and saves the new order. Previously only moves to a different date/time were handled, and the drop position was ignored.

### Added
- **Classroom Summary**: New button below the Learning Objectives in the lesson modal that generates a copy-ready text block (title, objectives, and numbered procedure steps) for pasting into the Google Classroom stream. The text is copied to the clipboard automatically and shown in a box for manual copying if needed.

## [2.1.8] - 2026-10-11

### Fixed
- **Notes Character Escaping**: Fixed an errant backslash escape character in daily special notes rendering to ensure notes display cleanly without stray slashes.

## [2.1.7] - 2026-09-28

### Fixed
- **Calendar Drag Date Persistence**: Moving a lesson to another day now updates its date and saves the change immediately on drop.

## [2.1.6] - 2026-09-28

### Fixed
- **Daily Assignments Date Filtering**: Corrected the default date value so the grid shows lessons scheduled for the current local day.
- **Assessment Display**: Fixed assessment text rendering in the Daily Assignments grid.

### Improved
- **Projector Readability**: Expanded the Daily Assignments modal and enlarged assessment, lesson, class, grade, and date text for classroom projection.
- Kept the desktop grid to two columns to provide more room for assessment text.

## [2.1.5] - 2026-09-27

### Added
- **Dynamic Footer Version Display**: Added a discreet page footer displaying the application version (`#app-version`) at the bottom of the layout.
- **Automated Release Tag Sync**: Integrated `loadAppVersion()` in `app.js` to automatically fetch and display the latest Git release tag directly from the GitHub API on page load, falling back gracefully to an internal constant when offline.

## [2.1.4] - 2026-09-27

### Added
- **Calendar Respects Custom Lesson Order**: Same-time-slot lessons now render on the calendar in the order set via the reorder panel, instead of alphabetically.
- **Drag-to-Reorder on Calendar**: Lessons can be dragged directly within the calendar view. Dragging a lesson left/right among other lessons in the same time slot inserts it at the dropped position based on mouse release location, while dragging to a different day/time still moves it as before.
- **Drop Position Indicator**: A live vertical indicator bar now tracks the pointer during a same-time-slot drag, snapping to the exact gap where the lesson will be inserted.

### Fixed
- **Modal Out of Sync After Calendar Drag**: Dragging a lesson between time slots on the calendar now refreshes the open edit modal's lesson counter and same-time reorder panel.
- **Reorder Race Condition Causing Reverted Changes**: Fixed a bug where dragging lessons in quick succession could save out of order. All lesson reorder saves are now queued and processed sequentially.
- **Calendar Drag Could Silently Fail to Save**: Hardened the calendar drag handler so date/time moves and modal refreshes always complete reliably.

## [2.1.3] - 2026-09-27

### Added
- **Interactive Grade Color Palette**: Restored interactive color swatch picker buttons (`renderGradeColorPalette`) for 6th Grade, 7th Grade, 8th Grade, 7A, Algebra, and 678 Combined in the lesson plan editor.
- **Global Scope Event Bindings**: Explicitly attached color selection functions (`window.selectGradeColor`, `window.updateGradeColorLabel`, `window.renderGradeColorPalette`) to the global `window` object for seamless inline HTML event execution.

### Fixed
- **Real-Time Color Label Sync**: Ensured the "Color Tag:" text and color indicator dynamically update in real time when swatches are clicked or custom grade names are typed.

## [2.1.2] - 2026-09-24

### Added
- **Same-Time Lesson Reordering**: Combined the modal counter badge (`[ Lesson 1 of 4 ▾ ]`) with an interactive dropdown to reorder lessons scheduled in the same time slot via drag-and-drop.
- **Schema-Safe Sequence Persistence**: Custom lesson sort orders are safely stored within `materials.sortOrder`, ensuring seamless data sync with Supabase without requiring database table changes.

### Fixed
- **Global Calendar Navigation**: Modal `← Prev` and `Next →` buttons now cycle through all scheduled calendar lessons while the counter badge reflects same-time slot counts.
- Fixed array state update sequence during drag-and-drop reordering to prevent unexpected list shuffling.

## [2.1.1] - 2026-09-24

### Added
- **Direct Inline Text Editing**: Click directly on any Objective badge, Assessment method, Material item, or Procedure step text to edit it in place.
- **Procedure Drag-and-Drop**: Added interactive drag-and-drop handles (`⠿`) to easily reorder procedure checklist steps.
- **Auto Dash Replacement**: Typing `--` or `---` in any input field automatically converts to an en-dash (`–`) or em-dash (`—`).

### Fixed
- Resolved click event propagation so clicking text triggers inline editing cleanly without initiating drag actions.
- Fixed array splice logic in procedure checklist reordering.
- Prevented drag events from intercepting inline text edit clicks.

## [2.1.0] - 2026-09-23

### Added
- **Lesson Modal Navigation**: Added `← Prev` and `Next →` header buttons alongside `ArrowLeft` / `ArrowRight` keyboard shortcuts to cycle through lessons sequentially while editing.
- **Auto-Save on Navigation**: Automatically commits and saves any pending edits to Supabase before transitioning to the previous or next lesson.
- **Dual Save Controls**: Added distinct **Save** (saves changes while keeping the modal open) and **Save & Close** (saves changes and closes the modal) buttons.

## [2.0.0] - 2026-09-23

### Changed
- **Supabase Backend Migration**: Replaced Google Apps Script and Google Sheets integration with direct Supabase PostgreSQL backend integration utilizing `@supabase/supabase-js`.
- **Native JSON Storage**: Lesson objectives, procedural checklists, assessment strategies, and materials/links are now stored natively as structured `jsonb` fields.
- **Instant Persistence**: Improved saving, updating, duplicating, and deleting performance, eliminating Google Apps Script cold-start delays.

## [1.7.0] - 2026-09-19

### Added
- **Daily Assessments & Checks Grid**:
  - Added a **📊 Daily Assignments** button in the left sidebar column below the flag widget.
  - Modal view displaying all scheduled assessments for a given date grouped cleanly by **Subject**.
  - Integrated date navigation with on-screen buttons (`Prev`, `Today`, `Next`) and keyboard `ArrowLeft` / `ArrowRight` shortcuts.
  - Automatically filters out subjects or lessons without active assessments for a streamlined view formatted for paper planners.
  - Included a 🖨️ Print View option.
- **Lesson Editor Modal Navigation**:
  - Added `← Prev` / `Next →` buttons and position counter (`Lesson X of Y`) to switch between lessons directly within the editor.
  - Full keyboard `ArrowLeft` / `ArrowRight` shortcut integration.
- **Remembered Autocomplete Datalists**:
  - Native `<datalist>` auto-suggestions for **Subject** and **Grade/Student** fields.
  - Automatically remembers past entries across sessions via `localStorage`, supporting `Down Arrow` selection and `Tab` / `Enter` auto-completion.
- **Interactive Custom Color Palette**:
  - Color tag picker for Grade/Student entries saved locally and synced to Google Sheets.
- **Procedure Reordering & Inline Editing**:
  - Drag-and-drop handle (`⠿`) to reorder lesson procedure steps.
  - Inline editing for objectives, assessments, materials text, web links, and procedure steps.

### Fixed & Improved
- **Instant Local Memory Update**: Updated `form.onsubmit` to mutate local `lessonsData` immediately upon saving, eliminating Google Apps Script read-after-write latency.
- **Procedure Array Serialization**: Fixed array destructuring in drag-and-drop drop handler to prevent nested array corruption when saving to Google Sheets.
- **Type Safety**: Ensured numerical values (such as numeric grade numbers) are safely cast to strings before passing to `escapeHtml()`.

## [1.6.0] - 2026-09-17

### Added
- **Modal Lesson Navigation**: Added `← Prev` and `Next →` navigation buttons and a position counter (`Lesson X of Y`) to cycle through saved lessons directly inside the modal editor.
- **Keyboard Arrow Navigation**: Supported `ArrowLeft` and `ArrowRight` hotkeys to switch lessons instantly in 0ms, with smart input detection to avoid triggers while typing.

### Fixed
- **Date Sorting & Selection Resilience**: Fixed date string parsing in `getSortedLessons()` to prevent `TypeError` crashes during event selection.
- **Form Listener Null Safety**: Added null-guards in `setupEventListeners()` to ensure smooth startup across HTML versions.

## [1.5.0] - 2026-09-13

### Changed
- **Grade-Level Color Palette**: Configured custom color palette mapping in `app.js` specifically for grade levels `6`, `7`, `8`, `7A`, `Alg`, and `678`.

## [1.4.1] - 2026-09-13

### Fixed
- **15-Minute Slot Alignment**: Configured FullCalendar `slotDuration: '00:15:00'` and `slotLabelInterval: '01:00:00'` so 15-minute lessons fit cleanly within their time grid boundaries without overflowing or triggering false side-by-side column splits on back-to-back morning schedules.

## [1.4.0] - 2026-09-13

### Added
- **Side-by-Side Overlapping Timeslots**: Configured FullCalendar `slotEventOverlap: true` and `eventOverlap: true` to display multiple lesson plans in the same time slot side-by-side.
- **Subject-Based Color Coding**: Added dynamic color mapping (`getSubjectColor`) to visually distinguish overlapping or adjacent lessons by subject at a glance.

## [1.3.2] - 2026-09-12

### Fixed
- **Apps Script Cold-Start Resilience**: Added an automatic background retry mechanism (`fetchWithRetry`) to `loadLessons()` that retries up to 3 times with backoff delays, silently resolving temporary Google Apps Script cold-start HTML redirects without raising false offline errors.

## [1.3.1] - 2026-09-12

### Fixed
- **Uncommitted Input Capture**: Added `commitPendingInputs()` to auto-commit any text typed into reactive fields (Objectives, Assessment, Materials, Procedure) when clicking **Save Plan** or **Duplicate**, preventing data loss if `Enter` was not pressed.
- **Resilient JSON Parsing**: Enhanced JSON field parsing (`safeJsonParse`) in `app.js` to cleanly handle nested stringified arrays and preserve legacy data when reopening existing lesson plans.

## [1.3.0] - 2026-09-12

### Added
- **Wide 2-Column Modal Layout**: Expanded the lesson plan editor modal (`#lesson-modal`) to a spacious `max-w-5xl` container with a top metadata bar and side-by-side content columns.
- **Reactive Enter-Key Badges**: Added `Enter`-key listeners across Objectives, Assessments, and Materials fields that clear input on enter and append items as styled badges.
- **Interactive Procedure Checklist**: Transformed the Procedure field into an interactive step-by-step checklist complete with completion checkboxes, progress counter (`X/Y completed`), and strike-through styling.

## [1.2.0] - 2026-09-12

### Added
- **Visual Mini-Calendar Duplication Picker**: Integrated an interactive month-grid calendar inside the duplication panel allowing single-click date toggling across any month.
- **Month Navigation**: Added month navigation controls (`← Prev` / `Next →`) to easily select target duplication dates across multi-month terms.
- **Quick Selection Tools**: Retained date range auto-fill alongside single-click calendar pickers with a 1-click "Clear All" action.

## [1.1.1] - 2026-09-12

### Added
- **Inline Web Link Manager**: Added an explicit **"+ Add Web Link"** button next to the Materials & Resources label, toggling an inline form to quickly attach titled web links without leaving the main modal.
- **Interactive Link Badges**: Attached web links display as styled, clickable **🔗 Title ↗** badge buttons directly below the materials text area with individual remove (`×`) controls.

### Changed
- **Freeform Materials Entry**: Restored direct freeform typing in the Materials & Resources text area for physical supplies (worksheets, graph paper, lab kits) alongside attached web links.

## [1.1.0] - 2026-09-12

### Added
- **Lesson Plan Duplication**: Added a "Duplicate" button and multi-date picker inside the lesson plan editor modal, enabling teachers to copy an existing plan to one or more target dates in a single step.
- **Materials & Hyperlinks Field**: Introduced a dedicated "Materials & Resources" field in the lesson plan form with auto-detection that turns pasted `http://` / `https://` web URLs into clickable badges for 1-click resource opening.

### Fixed
- **Sheet Headers Integration**: Ensured `materials` payload field maps cleanly to Google Sheets backend storage.

## [1.0.4] - 2026-09-10

### Added
- **Materials Field**: Added a dedicated Materials field (`#lesson-materials`) to the lesson plan editor modal in `index.html` to capture required classroom supplies.

### Fixed
- **Materials Persistence**: Updated `app.js` payload handling and `openModalForEdit` form population to save and load the materials field properly alongside Google Sheets header synchronization.

## [1.0.3] - 2026-09-10

### Added
- **Table-Integrated Special Notes**: Added a custom note row directly inside FullCalendar's header table (`.fc-col-header`) for exact column alignment and support for multiple notes per day.
- **Custom Tailwind Modals**: Replaced native browser popups (`confirm` / `prompt`) with styled modals for managing daily notes (`#note-modal`) and confirming lesson plan deletions (`#confirm-modal`).

### Changed
- **Weekend Visibility**: Hidden Saturday and Sunday (`weekends: false`) for a focused Monday–Friday workweek grid.
- **All-Day Time Range**: Configured clicks in the "All-day" slot area to default to **07:00–15:00** in the lesson plan form.
- **Axis Styling Parity**: Right-justified "All-day" and "Note" labels using FullCalendar's internal axis cushion classes for 1:1 typography and color matching.
- **Updated API Endpoint**: Pointed backend connection to the latest Google Apps Script Web App deployment.

## [1.0.2] - 2026-09-10

### Added
- **Half-Staff Flag Widget**: Integrated the national half-staff flag widget from halfstaff.org in a dedicated left sidebar container.

### Changed
- **Responsive Two-Column Layout**: Updated dashboard layout to a side-by-side flexbox structure featuring a left widget sidebar and a main calendar workspace.
- **Column Header Alignment**: Restructured header layout per column using an empty spacer block above the widget, aligning the top of the widget container horizontally with the calendar card.

## [1.0.1] - 2026-09-10

### Fixed
- **Date String Parsing**: Fixed ISO date string array splitting using `.at(0)` to feed clean `YYYY-MM-DD` strings into HTML date inputs, resolving browser validation warnings and unblocking form submission.
- **Time Formatting**: Corrected string method execution in `formatTimeForInput` to properly format hours and minutes.
- **Google Apps Script Header Mapping**: Fixed 2D array extraction (`getValues().at(0)`) in `doGet` and `doPost` to properly map payload keys to Google Sheets column headers.
- **Lesson Updates & Deletion**: Fixed row identification in Apps Script by checking Column A IDs (`allData[i].at(0)`), restoring full row update and deletion sync.

## [1.0.0] - 2026-09-10

### Added
- **Interactive Calendar Dashboard**: Month, Week, and Day calendar views powered by FullCalendar.js.
- **Time-Slot Selection**: Click or drag across time slots in Day/Week views to trigger lesson creation with auto-filled date and start/end times.
- **Lesson Management Modal**: Slide-over modal form to create, view, edit, and delete detailed lesson plans (Title, Subject, Grade, Objectives, Procedure, Assessment).
- **Google Sheets Backend Integration**: REST API wrapper built with Google Apps Script (`doGet`/`doPost`) for cloud persistence across devices without external database dependencies.
- **Real-Time Sync Status Indicator**: Visual indicator tracking connection and sync state (`Loading`, `Saving`, `All changes synced`, `Error`).
- **Responsive UI**: Responsive styling built with Tailwind CSS.
