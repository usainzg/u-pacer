# u-pacer

Predicts your splits in a trail race from your own pace at each gradient, then turns them into fuel, drop bags and a card to print. It runs entirely in the browser: no account, no build step, and your files are never uploaded.

**Open it at <https://usainzg.github.io/u-pacer/>**

## Run it

```bash
python3 -m http.server 8090 --bind 127.0.0.1
```

Then open <http://localhost:8090>. Any static web server works. It starts with a made-up race.

## Use it

1. **Open race GPX.** Waypoints within 500 m of the line become aid stations; peaks, viewpoints and turns are left out. A route from u-planner brings its stops along. If the file has none, add them or paste the list from the race website under *Course*. Then set the start.
2. **Course.** For each aid station: minutes stopped, cut-off, carbs eaten there, and whether there is water, a drop bag or crew. For each long descent: how rough it is.
3. **My pace.** Add FIT, GPX or TCX files of your own runs. Long, hilly ones say the most, and one of 2.5 hours or more also teaches how much you slow down. Every value can be changed by hand.
4. **Splits.** Best, likely and worst time at each aid station, as clock or race time, and the odds of making each cut-off.
5. **Fuel.** Carbs, water and sodium per hour, and the products you use. Gives what each section needs and how many of each thing to take.
6. **Drop bags.** A checklist for each place you pick things up, and what to buy.
7. **Cards.** One for the runner and one for the crew. Print them, or save as PDF.

The plan stays in this browser. *Save plan* makes a file to keep or to open on another device. It contains the pace of your runs, but not where you ran them.

## How the times are worked out

- **Pace by gradient.** The course is cut into 50 m steps, each with its gradient over 100 m. Your pace is interpolated between nine gradients from −30% to +30%; past those, vertical speed stays constant. Without recordings it is an estimate from flat pace, using the energy cost of slopes (Minetti et al., 2002).
- **Learning from runs.** Stops are left out. Gradients you have hardly run lean on the estimate, and are marked *estimated*.
- **Tiredness.** The first hour is free. After that each hour makes you slower by the percentage you see, levelling off in very long races at 80% slower at most.
- **Rough descents.** 15%, 30% or 50% slower than the descents in your own runs. A GPX does not say how rough the ground is, so the first choice is a guess from steepness.
- **Night.** Worked out from the sun at the race's place and date, at the time you get to each step.
- **Best and worst.** The race is run 500 times with varying form, tiredness, descents, night and stops. One in ten is faster than *best*, one in ten slower than *worst*. How much each of these varies is an assumption, not something measured from you.

Heat, altitude, mud, queues and getting lost are not included. Fuel figures are for planning, not medical advice: try them in training and drink to thirst.

## The code

| File | What it does |
| --- | --- |
| `js/course.js` | Distance, elevation, gradients, descents, where places lie on the line |
| `js/pace.js` | Pace at each gradient, tiredness, learning from recordings |
| `js/simulate.js` | Runs the race, 500 times over |
| `js/fuel.js` | Fuel per section and what goes in each bag |
| `js/sun.js`, `js/format.js` | Daylight; times, paces and time zones |
| `js/gpx.js`, `js/recording.js` | Read a race, and recorded runs (the second is a copy from u-planner) |
| `js/store.js`, `js/sample.js` | What a plan holds and how it is saved; the made-up race |
| `js/app.js` | Works everything out after each change, and answers clicks and files |
| `js/ui/` | The HTML of each tab, the charts, and safe updates of the page |

Tests need Google Chrome:

```bash
tests/run.sh
```
