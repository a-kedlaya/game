# Ring Road Bengaluru

An open-world driving game set in a compressed Bengaluru. It runs in a browser on a phone or a computer, with no build step. Every shop, story and tune in it is made up.

## Run it

It needs a browser with WebGL 2. Opening `index.html` straight from disk will not work, because browsers block JavaScript modules there. Serve the folder instead:

```sh
python3 -m http.server 8000
```

Then open <http://localhost:8000>.

## Controls

| Key | Action |
| --- | --- |
| Arrow keys | Walk, or drive and steer |
| Mouse | Look around on foot |
| Enter | Get in or out of a vehicle |
| Space | Jump, or handbrake in a vehicle |
| Shift | Run |
| E | Use, or start a job |
| Q, or click | Punch |
| H | Horn |
| B | Look behind in a vehicle |
| M | Open or close the map |
| C, R | Camera, radio |
| Esc | Pause |

W A S D works in place of the arrow keys, and F in place of Enter.

Enter sends you to the nearest door. Press it again, or a movement key, to change your mind on the way there. At more than about 20 km/h, getting out means jumping out.

On a phone, the left thumb moves or steers and the right thumb looks around. The map button is at the top right.

On the map, click or tap a place to set a route. **Whole city** shows everything at once.

## What is in it

- Six story missions, auto fares, dosa deliveries and a timed Ring Road lap
- Eleven vehicle types, from autos and scooters to buses and water tankers
- Front doors that open, and people who climb in, get out or are pulled out of the seat
- Traffic that follows signals, and police who chase by car and on foot
- Day and night, monsoon rain and wet-road reflections
- Majestic, M.G. Road and the metro, Cubbon Park, Vidhana Soudha, Lalbagh, Silk Board, Bellandur lake and Whitefield

Progress is saved in the browser's local storage.

## Code

| File | What it does |
| --- | --- |
| `index.html` | Page, menus, HUD and styles |
| `js/main.js` | Start-up, frame loop, automatic graphics quality |
| `js/world.js` | City layout, lanes and ground |
| `js/city.js` | Streets, buildings, landmarks, flyover and metro as meshes |
| `js/props.js` | Trees, stalls and other repeated street objects |
| `js/materials.js` | Shaders and the shared lighting model |
| `js/sky.js` | Sun, sky and weather |
| `js/render.js` | Shadows, reflections, bloom, colour grade, quality presets |
| `js/textures.js` | Every texture, painted at load time |
| `js/vehicles.js` | Vehicle models |
| `js/people.js` | People and animal models |
| `js/sim.js` | Shared state, physics and collisions |
| `js/traffic.js` | Traffic, signals and metro trains |
| `js/folk.js` | Pedestrians, vendors, dogs and cows |
| `js/player.js` | Player and chase camera |
| `js/board.js` | Getting in and out of vehicles, for the player, passengers and police |
| `js/police.js` | Heat level, pursuit and fines |
| `js/missions.js` | Story, side jobs and pickups |
| `js/audio.js` | Generated sound and three radio stations |
| `js/ui.js` | HUD, maps, touch, keyboard and mouse |
| `js/util.js` | Maths, random numbers and geometry helpers |

## Credits

- [three.js](https://threejs.org) r159, MIT licence, included in `lib/`
- Anek Kannada and Overpass, loaded from Google Fonts

There are no image, model or audio files. Everything else is generated in code.
