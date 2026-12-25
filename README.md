# u-pacer

Predicts your splits in a trail race from your own pace at each gradient, then turns them into fuel, drop bags and a card to print. It runs entirely in the browser: no account, no build step, and your files are never uploaded.

**Open it at <https://usainzg.github.io/u-pacer/>**

## Run it

```bash
python3 -m http.server 8090 --bind 127.0.0.1
```

Then open <http://localhost:8090>. Any static web server works. It starts with a made-up race.

## Use it

1. **Open race GPX.** Waypoints within 500 m of the line become aid stations; peaks, viewpoints and turns are left out. A route from u-planner brings its stops along. If the file has none, add them or paste the list from the race website under *Course*; give the official length too, and the kilometres are stretched to fit your GPX. Then set the start, and a goal time if you have one: the whole plan follows it, and it says how much faster than your own pace that is.
2. **Course.** For each aid station: minutes stopped, cut-off, carbs eaten there, and whether there is water, a drop bag or crew. For each long descent: how rough it is. Also a hot afternoon, and slow ground such as mud, snow or scrambling.
3. **My pace.** Add FIT, GPX or TCX files of your own runs. Long, hilly ones say the most, and one of 2.5 hours or more also teaches how much you slow down. Every value can be changed by hand.
4. **Splits.** The profile at the top shows the light at the hour you get to each place, climbs brighter the steeper they are, rough descents in pink, and the distance and climb of each section. Move over it, or use the arrow keys, to read any point. Below it are the best, likely and worst times at each aid station, as clock or race time, and the odds of making each cut-off. *Compare with a recording* puts the real times of a race you have run beside the predicted ones, and *Match my effort to it* corrects the difference. *Long climbs* shows when you start each one, how long it takes and how many metres you climb per hour.
5. **Fuel.** Carbs, water and sodium per hour, and the products you use. Gives what each section needs and how many of each thing to take.
6. **Drop bags.** A checklist for each place you pick things up, and what to buy.
7. **Cards.** One for the runner, with the way from each place to the next, and one for the crew, with a list to tick and room to write down when you came in. *Race profile* adds the profile to both. They are made for black and white. Print them, or save as PDF. *Bag labels* prints one label for each drop bag. *Link for my crew* opens the whole plan on their phone, where they can note when you come in and see the new times; *Send as a message* is only text. *GPX for my watch* saves the race with your aid stations as waypoints named with their likely time.
8. **Race day.** Press *I am at … now* at each aid station, or type the time. The times and cut-off odds of the rest follow, and it says what the goal would still take. What to take follows too, with a warning when the bags hold too little or it will get dark sooner than planned. The cards and bags stay as planned.

**My races** keeps every race you open, in this browser only. Your pace, fuel and products are shared by all of them. From there you can save a plan as a file, to keep or to open on another device. It contains the pace of your runs, but not where you ran them.

**A plan from a link** is kept apart from your own plans on the device that opens it. The plan is inside the link itself, after the `#`, which browsers never send to the server. It holds the height profile with a rough position (about 100 m), aid stations, notes, fuel and your pace, and no recorded runs. Anyone with the link can read it. Times noted on one phone do not reach the other.

**Without a signal** the app still opens once you have visited it online. On a phone, choose *Install app* or *Add to Home screen* in the browser menu.

## How the times are worked out

- **Pace by gradient.** The course is cut into 50 m steps, each with its gradient over 100 m. Your pace is interpolated between nine gradients from −30% to +30%; past those, vertical speed stays constant. Without recordings it is an estimate from flat pace, using the energy cost of slopes (Minetti et al., 2002).
- **Learning from runs.** Stops are left out. Gradients you have hardly run lean on the estimate, and are marked *estimated*.
- **Tiredness.** The first hour is free. After that each hour makes you slower by the percentage you see, levelling off in very long races at 80% slower at most.
- **Rough descents.** 15%, 30% or 50% slower than the descents in your own runs. A GPX does not say how rough the ground is, so the first choice is a guess from steepness.
- **Night.** Worked out from the sun at the race's place and date, at the time you get to each step.
- **Best and worst.** The race is run 500 times with varying form, tiredness, descents, night and stops. One in ten is faster than *best*, one in ten slower than *worst*. How much each of these varies is an assumption, not something measured from you.

- **During the race.** Your real times are compared with the predicted ones. The longer you have run, the more the difference counts for what is left, and the closer best and worst come together.

Altitude and getting lost are not included. Heat, mud and queues are only there if you add them. Fuel figures are for planning, not medical advice: try them in training and drink to thirst.

## The code

| File | What it does |
| --- | --- |
| `js/course.js` | Distance, elevation, gradients, climbs, summits, descents, where places lie on the line |
| `js/pace.js` | Pace at each gradient, tiredness, learning from recordings |
| `js/simulate.js` | Runs the race, 500 times over |
| `js/follow.js` | Lines up a recording of the race with the course |
| `js/fuel.js` | Fuel per section and what goes in each bag |
| `js/sun.js`, `js/format.js` | Daylight; times, paces and time zones |
| `js/gpx.js`, `js/recording.js` | Read a race, and recorded runs (the second is a copy from u-planner) |
| `js/link.js` | Packs a plan into a link, and reads it again |
| `js/share.js` | The message for the crew and the GPX for the watch |
| `js/stations.js` | Reads a pasted list of aid stations |
| `js/store.js`, `js/sample.js` | What a plan holds and how it is saved; the made-up race |
| `js/library.js` | Keeps every race in the browser's database |
| `js/app.js` | Works everything out after each change, and answers clicks and files |
| `js/ui/` | The HTML of each tab, the charts, and safe updates of the page |

`sw.js` stores the app for use without a connection. It is off on `localhost`, so that a reload always shows your changes. A new file in `js/` must be added to its list; the tests check it.

Tests need Google Chrome:

```bash
tests/run.sh
```
