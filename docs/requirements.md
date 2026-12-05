# Padel Turrar Tournament Manager Requirements

This document outlines the functional and non-functional requirements for the Padel Turrar Tournament Manager application.

## Functional Requirements

### 1. Format and Schedule Selection
- **Format Choice:**  
  - At setup the user chooses the tournament format: **Americano** (the default) or **Mexicano**.
  - Americano plays a preconfigured, rotating-partner schedule. Mexicano has no precomputed schedule: its rounds are generated one at a time, round 1 as a random draw and every later round from the live standings (see §5).
  - The chosen format is saved right away, so it survives a page reload both before and after the tournament starts, and it is stored with every saved tournament. Tournaments saved before formats existed load as Americano.
- **Americano Schedule Choice:**  
  - The user can choose from several preconfigured schedules, one for every player count from 8 to 24.
  - Each schedule is stored as a separate JavaScript file (e.g. `12p11r.js`, `13p13r.js`, etc.) that sets a global table (e.g. `window.schedule12p11r`). Every table is loaded up front by its own `<script>` tag in the page head, so each option in the schedule selector needs a matching script tag; choosing a schedule only looks up the table already loaded.
  - A player count that is a multiple of 4 plays every player every round (N - 1 rounds). Any other count fills floor(N/4) courts and the remaining players rest each round; its schedule runs N rounds, so every player rests the same number of times (N mod 4) and plays the same number of games. Each round shows which players rest.
- **Mexicano Setup:**  
  - The user chooses a player count from 8 to 24 (default 12) and the points per game; there is no schedule to choose.
  - At any count that is not a multiple of 4, floor(N/4) courts play and the remaining players rest each round, shown above the courts as in Americano.
  
### 2. Global Controls
- **Global Total Points:**  
  - The user can select the total points per game (options: 16, 21, 24 or 32; default 24). The selected total governs every match in both formats.
  - With the odd total of 21 a game cannot end level.
  - The total is fixed once the tournament starts and is stored with the tournament.
- **Tournament Name:**  
  - The user must provide a tournament name before starting the tournament.
  - The application will validate that the name is not empty.
  - If the name already exists in saved tournaments, the system will append a hyphen and a number (or increment the number) to ensure uniqueness.
- **State Persistence:**  
  - The state (format, selected schedule or Mexicano player count, points total, current round, scores, tournament name, and custom settings such as court names) is automatically saved to and restored from localStorage so that progress is retained across page reloads or crashes.

### 3. Player Management
- **Player Name Inputs:**  
  - A table or grid of input fields (one per player) is generated dynamically: in Americano from the players of the selected schedule, in Mexicano from the chosen player count.
  - Each player has an input field with a default placeholder (e.g., "P1", "P2", ...).
  - When validating, empty inputs are replaced with their default placeholder values.
  - Player names must be unique; the application will warn the user if duplicates are detected.
  - Changes to player names immediately update the tournament state and match team names.

### 4. Court Customization
- **Custom Court Names:**  
  - There is a dedicated settings section where the user can provide custom names for each court.
  - By default, courts are labeled "Court 1", "Court 2", etc.
  - Custom court names are saved as part of the tournament state and used when rendering the matches.

### 5. Tournament Workflow
- **Start Tournament:**  
  - When starting the tournament, the application validates that a tournament name is provided (and auto-generates a unique name if necessary).
  - In Americano, the player names are randomized when the tournament starts: they are shuffled onto the schedule's player positions. Mexicano does not shuffle the names; its randomness is the round-1 draw (see Mexicano Round Lifecycle below).
  - Once the tournament starts, the settings panel is hidden and its setup choices are locked: the format, the schedule or player count, the points total, the player names and the "Start Tournament" button are disabled. The "Tournament Settings" button reopens the panel during play; there the tournament name, the court names and the saved-tournament controls (the list, "Load Tournament" and "Delete Tournament") stay usable.
- **Round Navigation:**  
  - The interface displays the current round along with navigation controls.
  - The round header includes:
    - A left-aligned element for the round title.
    - A center section featuring "PREVIOUS ROUND" and "NEXT ROUND" buttons (and, in Mexicano, "GENERATE NEXT ROUND" on the latest round).
    - A right-aligned section with buttons for saving the current tournament and starting a new tournament.
- **Score Input:**  
  - Each match has score input fields for each team. When a score is entered for one team, the corresponding team’s score is automatically calculated based on the selected global total.
  - A score completes only once its entry can no longer grow: when no further digit could make it another valid score (out of 24: "3", "12" or "0" complete at once), or when the Organizer ends the entry by leaving the score field (pressing Enter, or using a round-header button without leaving the field, ends it too). While a further digit could still make it another valid score ("1" or "2" out of 24, on the way to 12 or 20; an emptied field), the opposing score stays empty and the match's result is held: nothing new is recorded, saved, counted by the standings or by "GENERATE NEXT ROUND", and a result recorded before stays until the entry completes. So a score typed digit by digit, however slowly, never shows the result of its first digit. A 0 completes at once: typing "05" afterwards records 0-24 first, then 5-19. Leaving or reloading the page while an entry is held drops it: nothing of it is recorded, and a result recorded before stays.
- **Mexicano Round Lifecycle:**  
  - Rounds are generated one at a time. Round 1 is a random draw, made once when the tournament starts.
  - Every later round is paired from the standings after the latest round (see §6): the fielded players are grouped in fours by rank (1st-4th, 5th-8th, ...), and within each group 1st and 4th play against 2nd and 3rd. Court 1 holds the top group. Players who share a placement are taken in player-list order (in Mexicano, the order of the player-name inputs), which is the order the standings list them in.
  - At a count that is not a multiple of 4, the resting players are chosen before the groups are formed. In round 1 nobody has rested yet, so the players drawn last in the random draw rest. From round 2 on, the players with the fewest rests so far sit the round out; among equally rested players the lowest-ranked rests first, and among equally rested players who share a placement the one later in the player list rests first.
  - "GENERATE NEXT ROUND" is offered on the latest round and works only once every match in it has a complete, valid score (the two scores sum to the points total). Until then the app names the courts still waiting for a score and marks them. The button stays focusable (it is marked unavailable, never disabled): activating it before then generates nothing and opens no confirmation, and the app announces again which courts are still waiting.
  - Generating the next round locks the scores of every earlier round: they remain viewable through round navigation but can no longer be edited. Generating asks the Organizer to confirm the scores it locks: it first shows every match of the round with both teams and their scores, and nothing is generated until the Organizer confirms. A Mexicano tournament stops at 128 rounds: once the 128th round is reached, no further round can be generated.
  - Americano is unaffected: every round's scores stay editable.
- **Tournament Control Functions:**  
  - The user can save, load, and delete tournaments: "Save Tournament" is in the round header; loading and deleting a saved tournament are in the settings panel (reopened during play with the "Tournament Settings" button).
  - Load and Delete act on the saved tournament selected in the list, not on the name in the tournament name field. Delete asks for confirmation, naming the selected tournament, and resets the running tournament only when the deleted save is the running tournament's own; deleting any other saved tournament leaves the running tournament as it is. With no saved tournament selected, or nothing saved any more under the selected name, Delete says so and deletes nothing.
  - The "New Tournament" function offers an option to save the current tournament before clearing the state for a new setup. On a tournament in progress it asks what becomes of that tournament, with three choices: "Save and start new" saves it, then clears it for a new setup (if it cannot be saved, it is kept, and nothing is cleared); "Discard and start new" clears it without saving; "Keep playing" changes nothing. Keep playing is the choice focused when asked, and closing the question with Escape or a click outside it also keeps playing: the tournament in progress is never discarded unless the Organizer chooses to. A click or tap on "Discard and start new" made within half a second of the question appearing, or of the last such click or tap not taken, is not taken: the second click or tap of a double one on New Tournament can land there before anything was read.

### 6. Standings and Tiebreak
- The standings after each round rank players by total points, highest first.
- When exactly two players are level on points, the one who scored more points across the games where they were on opposing teams ranks higher.
- Two level players who never opposed each other, or whose mutual games are also level, share the same placement. A tie between three or more players is always shared.
- Shared placements follow standard competition ranking: players sharing a placement repeat it and the next placement is skipped (1, 1, 3).
- Players who share a placement are listed in player-list order: the standings are sorted by points with a stable sort, so players who share a placement keep the order of the player list. A two-way tie resolved head-to-head is not shared: its winner is listed first, whatever the player-list order.
- Mexicano pairs each new round by these same standings, in the order the standings list the players. So players sharing a placement are taken in player-list order for pairing, and the same order decides who rests among equally rested players who share a placement: the one later in the player list rests first.

## Non-Functional Requirements

### 1. Client-Side Deployment
- The application is implemented entirely with HTML, CSS, and JavaScript.
- It should run directly in the browser and be deployable to GitHub Pages without requiring a server.

### 2. State Robustness
- The application auto-saves state (e.g., before unload) so that in the event of a reload or crash, the tournament can be resumed without data loss.
- All user-entered configurations (format, points total, tournament name, player names, court names, scores) must be persistently stored in the browser.
- If an auto-save fails, a warning stays visible at the top of the page until a later auto-save succeeds; that save stores the whole state, including the changes made in the meantime.
- While the warning is shown, a failed save is retried without waiting for a further change: when the user returns to the page, and when another tab frees some of the site's local storage (removes or shortens a value other than the tournament state itself). Retries are spaced out, at most one pending at a time, so storage changes never drive more than one retry per second. An event for the tournament state's own key never triggers one (another tab's Delete of a saved tournament still does, through the saved-tournament list it shortens), nor does a change to session storage, nor another tab clearing the site's storage: clearing removes the tournament state too, so the warning stays until the next save that works (the user's next change, a return to the page, hiding or leaving it, or another tab freeing storage as above), which writes the tournament state back. A retry that succeeds clears the warning; one that fails changes nothing. While saving works, nothing is retried.
- Several tabs share the one stored tournament state, and each save writes its tab's whole state: a retry, like any save from a tab left open with older state, can overwrite a newer state another tab saved or undo its Delete or New Tournament, and it can now happen without anyone changing anything in that tab (on returning to it, when another tab frees storage, or when it is hidden or left).
- While the warning is shown, hiding or leaving the page tries the save again, each time the page is hidden or left. When the user leaves or reloads and that save fails too, the application asks the browser to have the user confirm leaving, since the changes made since the last successful save would be lost. That confirmation is the browser's own, best-effort prompt: browsers show it only after the user has interacted with the page, and many mobile browsers never show it. Without the warning shown, the page is left without a prompt.

### 3. Responsiveness and Adaptability
- The layout adapts dynamically:
  - The number of courts is determined based on the number of players: floor(N/4) courts (e.g., 20 players require 5 courts so that every player can compete simultaneously; 22 players also use 5 courts, and 2 players rest each round).
  - The UI supports dynamic reordering and resizing of components.
  - On a phone screen 390 CSS pixels wide, every court's score entry is on screen and the page does not scroll sideways.
- The design prioritizes readability:
  - Player names are displayed in large input fields (or within a table/grid) to maximize legibility.
  - The scoreboard’s points column is constrained to a fixed width (e.g., 5 characters wide).

### 4. Visual Design and User Experience
- **Navigation Elements:**  
  - Round navigation buttons appear above the courts, centered.
- **Scoreboard:**  
  - The scoreboard displays player rankings with colored rows, by each player's placement after the tiebreak (§6), not by row position:
    - Gold for placement 1, silver for placement 2, bronze (or a bronze-like color) for placement 3, and light grey for every other placement.
    - Players sharing a placement share its color, and the next placement is skipped: two players sharing first are both gold, and the next player is bronze (placement 3), with no silver row.
- **Customizability:**  
  - Users can customize the appearance of the courts and other elements (e.g., by providing custom court names).

## Additional Considerations
- The project should include automated tests (e.g., using Playwright) to verify functionality such as state persistence, score calculation, and UI responsiveness.
- Requirements are maintained under version control in the repository to keep documentation up-to-date with code changes.

---

