# Valorant sensitivity finder

A small browser game that helps you find your Valorant mouse sensitivity. You play short aim drills at several hidden sensitivities. The app compares your scores and recommends one.

**Play it here: https://r0shan-jha.github.io/valorant-sens-finder/**

It runs in your browser. There is nothing to install and no account. Your settings and results stay in your browser.

## How to start

You need a desktop computer, a mouse and a browser. It was tested in Microsoft Edge on Windows.

Open the link above to play. To keep a copy on your computer instead:

1. On this GitHub page, click the green **Code** button, then **Download ZIP**.
2. Extract the ZIP file.
3. Double-click `index.html`. The app opens in your browser.

If you use git, you can clone it instead:

```
git clone https://github.com/r0shan-jha/valorant-sens-finder.git
```

## How to use it

1. Enter your mouse DPI. You can find it in your mouse software.
2. Enter your current Valorant sens. You can find it in the Valorant settings.
3. Optional: click **Check my sens** and turn until the orange line comes back to the centre. The same mouse movement should make one full turn in Valorant.
4. Pick a test length and click **Start test**.
5. Click the screen to begin each block. Play the drills as they appear.
6. Read your recommended sens on the results screen.

Press Esc to pause. The current block then starts again from the beginning. After Esc, you can also click **Exit to setup**, which discards the unfinished test.

| Test | Blocks | Time | Reliability |
|---|---|---|---|
| Full | 16 | About 15 minutes | Better |
| Quick | 5 | About 5 minutes | Lower. Confidence never goes above medium. |

## What happens in a block

Each block uses one sensitivity. The app does not tell you which one until the end.

| Part | What you do | Share of the score |
|---|---|---|
| Warm-up | Click targets for 10 seconds to get used to the feel | Not scored |
| Flicks | Click 20 targets that appear far from the crosshair | 45% |
| Small corrections | Click 15 small targets close to the crosshair | 35% |
| Tracking | Keep the crosshair on a moving target for 10 seconds | 20% |

Slow hits and missed clicks lower your score.

## How to read the result

- **Recommended sens** is the number to type into Valorant.
- **Mouse distance for a full turn** is how far you move the mouse to turn 360 degrees.
- **Confidence** is low, medium or high. Low means the scores were too close to call, so the app tells you to keep your current sens.
- **Good range** shows the sensitivities that should score within one point of the best. When confidence is low, it shows the whole range that was tested.

People score better near the sens they are used to. Repeat the test on another day before you switch.

## Your flicks and your time

The results screen also tells you how you aim. This does not change your score or the recommended sens.

- **Your flicks** shows where your first fast movement stopped, before any correction. Past the target is an overflick. Short of it is an underflick. The table splits this by direction, distance and sensitivity, and the list says what to practise. Advice appears only when the pattern is clear.
- **Where your time goes** splits the time per target into reacting, flicking, and correcting with the click.

## How it picks a sens

1. The first round tests five sensitivities, about 0.71 to 1.41 times your current one, in random order. The full test then repeats them in reverse order, so that getting better with practice does not favour one of them.
2. The app fits a curve through your scores and finds its highest point.
3. The full test plays a second round of six blocks close to that point, then fits the curve again.
4. If the difference could easily be luck, the app keeps your current sens.

The app turns the view 0.07 degrees per mouse count at sens 1, and uses a 103 degree field of view, to match Valorant.

## If something feels wrong

- **The app warns about mouse acceleration.** Turn off "Enhance pointer precision" in the Windows mouse settings.
- **Clicking does not start the block after Esc.** Wait a second and click again. The browser adds a short delay.
- **The best sens is at the end of the tested range.** Run the test again with the recommended number as your current sens.

## Files

The app is plain HTML, CSS and JavaScript with no build step.

| File | What it does |
|---|---|
| `index.html`, `styles.css` | The page and its look |
| `app.js` | Screens, test flow and drawing |
| `game.js` | The drills, targets and hits |
| `input.js` | Mouse lock and raw mouse input |
| `math.js` | Sensitivity, angle and 3D view maths |
| `flicks.js` | Overflick and underflick assessment, and the time split |
| `scoring.js` | Scores, curve fit and recommendation |
| `session.js` | Which sensitivities to test, and in what order |
| `results.js` | Results screen, graph and saved past tests |

## Note

This is a fan project. Riot Games did not make or endorse it. Valorant is a trademark of Riot Games.
