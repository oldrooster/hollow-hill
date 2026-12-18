# Hollow Hill: 3D game proof of concept

A walkabout in the browser: a procedurally generated island of rolling hills and
woods, with a wooden mansion you can enter and, at the end of a signposted trail,
a beach house by the sea, built from a real floor plan and 3D model. A second trail leads
to the great tree, with a spiral staircase to an elven house. Its size (about 40–130 m), branches
and lights are different in every world. Under the island, 3 to 5 small stone huts lead down stairs
into dim, lantern-lit tunnels that meet in a domed chamber. Built with Three.js. Every model and
animation is generated in code. Surface detail comes from eight material images in
`src/textures/`, made with Gemini; they are part of the build, so no API key is needed.

## Run it

    npm install
    npm run dev        # http://localhost:5173

## Deploy it

    ./deploy.sh

First copy `.env.example` to `.env` and fill it in: `REGISTRY` is the Docker registry to push to, and
`VITE_HOUSE_NAME` is the name on the beach house's sign (it defaults to "The Beach House"). `.env` is
not committed. `deploy.sh` builds an image and pushes it to `$REGISTRY/hollow-hill:latest`. The commands
to pull and start it on the server are at the top of `deploy.sh`. It uses port 8083.

Without Docker: `npm run build`, then `npm start` (set `PORT` to change the port from 8083).

The container runs `server/index.js`, which serves the game and links players together. If a reverse
proxy sits in front, it must pass WebSocket connections through. `dist/` also works on any plain web
server, at the root or under a sub-path, but only for playing alone.

## Playing together

When someone is already playing, the start screen shows a **Join world** button. It opens their world
and puts you beside them. Two people who start the same world and season meet there too. Up to 8 can
share a world, with one clock between them. Players pass through each other.

Anyone who can open the game's address can join. The server stores nothing and asks for no names.

## Controls

|      | PC | iPad |
|------|----|------|
| Walk | W A S D or arrow keys | Drag on the left |
| Run  | Hold Shift | Push the stick to its edge |
| Jump | Space (hold for a higher jump) | Jump button |
| Shoot, swing, fling or throw | Click, or F (hold to repeat) | Shoot / Swing / Fling / Throw button |
| Look | Click, then move the mouse (Esc frees it) | Drag on the right |
| Zoom | Mouse wheel | not available |
| Time of day | Clock button, top right, or T to skip an hour | Clock button, top right |
| Open or shut the front door, wind the hall clock | E, when near | The button that appears |

The archer shoots where the camera looks, aimed a little high so the arrow can drop. Look up for a
longer shot. Arrows fly fast and leave a fading streak, and stay where they land for 30 seconds. The explorer swings her sword in a half-circle
in front of her, and back the other way if you press again, with a short pause between cuts. The
gardener takes a pumpkin from the sack at her hip, draws her slingshot and flings it: slow, but each
pumpkin bursts with a big orange splat that catches everything within 3 m. The ninja throws spinning
stars, one from each hand in turn, about three a second. None of them can hurt another player.

### Animals by day, hunters by night

Each hero has 5 hearts, shown top left (and over other players' heads), with a score beside them.
The walk begins with 10 of the season's animals about the island. By day they can't be hurt, and at
nightfall each one shudders, bursts apart and turns into something that hunts you:

| Season | By day | By night |
|---|---|---|
| Spring | A fawn, wandering and grazing | A tall antlered creature that walks at you (2 m/s) and punches |
| Summer | A bumblebee drifting about | A flying killer bee, spiked, with shark's teeth and a long stinger |
| Autumn | A squirrel hopping about | A big skeletal squirrel with a burning tail, sharp teeth and long claws. It dashes about 5 m at a time, zig-zagging, and freezes between dashes |
| Winter | A snowman, standing still | A cracked, rabid snowman that shuffles after you and throws snowballs |
| Spring (also) | A little peach bunny, hopping | A huge, muscular grey bunny standing upright, with buck teeth and red eyes. It walks (a little faster than the others) and leaps at you from up to 9 m away |

In spring the herd is half fawns and half bunnies.

"You are being hunted" shows once, at nightfall. Then another one appears at least 100 m away every
20 seconds of night. Each night after that they come 5 seconds sooner, down to every 5 seconds, then
a second sooner each night, down to every 2. Hunters can't follow you down into the
tunnels, though they wait above. Hunters come in three strengths: half have 3 hit points; some have
4, with a light red shade, 1.2 times the size and 1.2 times the speed; and some have 5, a deeper red,
1.5 times the size and 1.3 times the speed. A star or a sword cut takes 1 hit point, an arrow 2 and a
pumpkin 3 (to everything in the splat), and the blow that finishes one earns a point. A blow,
snowball or web that lands costs a heart, or two from one of the strongest (5 hit point) creatures. With no hearts left you fall, and a few seconds later you
get up at the start with full hearts. At dawn they turn back, and 10 more animals wander onto the
island for each player, so the herd grows day by day (up to 80 for each player).

On the start screen you can give your name (others in the world see it over your head and in the
tally) and choose how many **Nights** the game lasts (5 unless you choose 3, 7 or 10). At the dawn
after the last night the game ends with a podium for the top three, scored as kills less 5 for each
death. You can then play again or keep exploring, unharmed. **Day** sets how long a full day and night lasts. **Friendly** keeps the
animals as they are all night (no hunters, no hearts, no spiders). **Madness** is the opposite: the
herd mixes all five kinds of animal, and at every count one of each kind of hunter appears. Each
dawn brings 5 of each kind for each player (up to 120).

Each animal belongs to one player: the first player in a world brings the herd, and night-time
creatures hunt the player whose game made them. Friends see them all and can fight them too.

In the mansion's hall, the grandfather clock can wind the day on to nightfall (it asks first), for
when you want to get straight to the fighting. The front door can be opened and shut, and a shut
door keeps creatures out too.

### Powerups

Every 20 seconds of night a bolt of light strikes somewhere on the island, often near a player, and
leaves a powerup glowing in a column of light. Walk into one to use it. They stay until taken or
until dawn, and everyone in the world sees the same ones.

| Powerup | What it does |
| --- | --- |
| Speed boost | Walk and run twice as fast, for 60 seconds |
| Stronger hits | Double damage, for 60 seconds |
| Swift weapons | Bow, sword, slingshot or stars twice as fast, for 60 seconds |
| Fire trail | Leaves flames behind you for 60 seconds; each burns for 5 seconds, doing 1 damage a second to creatures in it |
| Invulnerability | Nothing can hurt you, for 60 seconds |
| Extra heart | +1 heart, up to 7 |
| Shield | Takes the next hit instead of you, up to 3 |

Falling loses all your powerups and shields.

### The brood mother

Every night a huge spider, the brood mother, wakes in the domed chamber where the tunnels meet. She
stays in the middle of the chamber and goes for whoever is nearest down in the tunnels: she bites
anyone who comes within about 4 m, and spits webs further off. A web costs a heart and slows you to
under half speed for 5 seconds. She has 20 hit points on the first night and 5 more each night after,
times 1.4 for each player in the world (and again whenever someone joins while she is awake). Her
health shows as a bar at the bottom of the screen while you are near her. Whoever kills her earns 10
points, and she stays dead until the next night.

Every 5 seconds a spiderling hatches beside her (up to 16 at a time). It has 3 hit points, and makes
its way up one of the passages, picked at random, biting any player it sees on the way. Once out of
the hut it hunts a player picked at random, like the other creatures. At dawn all the spiders die.
In a shared world, the player who has been there longest wakes her; if they leave, the next longest
does.

The panel under the hearts keeps a tally for each player of the creatures they have killed and the
times they have fallen.

## Address options

- `?seed=oak` builds a particular world. Any text works, and the same seed always gives the same world.
- `?day=60` sets how many real seconds a full day lasts. `?day=0` stops the clock.
- `?time=21.5` sets the starting hour, from 0 to 24.
- `?season=spring`, `summer`, `autumn` or `winter`, the same as the choice on the start screen. The default is summer, set in `src/season.js`.
- `?snow=2` sets how much snow falls, from 0 (none) to 2. It also applies to autumn leaves and spring petals.
- `?quality=high|medium|low|lowest` fixes the detail level. Otherwise it drops automatically when frames run slow.
- `?start=tree` starts at the foot of the great tree.
- `?start=beach` starts outside the beach house instead of at the mansion.
- `?hero=archer`, `explorer`, `gardener` or `ninja` picks the hero, the same as the choice on the start screen. The default is the archer, set in `src/hero.js`.
- `?cloak=a63f3b` sets the archer's colour, `?tunic=46659c` the explorer's, `?dress=b8553f` the gardener's and `?suit=33363f` the ninja's, as a hex code without the `#`.
- `?hunt=10` brings a creature every 10 seconds of night instead of every 30. `?hunt=0` turns the animals off altogether.
- `?herd=4` starts with 4 animals instead of 10.
- `?friendly=1` is the same as Friendly, and `?madness=1` the same as Madness.
- `?stats` shows the frame rate, detail level and triangle count.
- `?debug` exposes `window.game` in the console.

Options combine, for example `?seed=oak&day=300&time=17`.

The defaults are `DAY_SECONDS` (300) and `START_HOUR` (9) at the top of `src/daycycle.js`,
along with the sky colours and how high the sun and moon climb.

## Changing the textures

Put raw square images named `grass`, `dirt`, `rock`, `sand`, `snow`, `wood`, `cloth` and `leather`
in a folder, then run (needs numpy, scipy and Pillow):

    python3 tools/prepare_textures.py <that folder> src/textures

This makes them seamless and keeps only their surface detail. Colours come from the game's own palette.

## Where things are

| File | What it does |
|------|--------------|
| `src/main.js` | Start-up, lighting, quality levels, main loop |
| `src/terrain.js` | Island shape, ground colours, path |
| `src/nature.js` | Trees, rocks, flowers, grass |
| `src/mansion.js` | House, rooms, furniture and their collision boxes |
| `src/beachhouse.js` | The beach house, its furniture, tree and signs |
| `src/greattree.js` | The great tree: staircase, elven house, branches, lights, and how the hero climbs it |
| `src/tunnels.js` | Plans the tunnels from the seed; builds the huts, stairs, passages, chamber and lanterns; keeps you inside them |
| `src/site.js` | Picks and levels the spots for the beach house and great tree, routes the trails |
| `src/kit.js` | Building blocks both houses are made from |
| `server/worlds.js` | Who is in which world; passes movements and the clock between players |
| `server/index.js` | Serves the built game, for the container |
| `src/net.js` | The link to the server |
| `src/others.js` | Draws the other players |
| `src/textures.js` | Loads material images; makes bump and shine maps |
| `src/hero.js` | Skeleton, materials and movement shared by the heroes; `DEFAULT_HERO` picks one |
| `src/chooser.js` | Hero and colour choices on the start screen |
| `src/hero-archer.js` | The archer: hair, tunic, bow and quiver |
| `src/hero-explorer.js` | The first hero: hat, braids and backpack |
| `src/hero-gardener.js` | The gardener: straw hat, apron, pumpkin sack and slingshot |
| `src/hero-ninja.js` | The ninja: mask, headband, sash, sword on her back and throwing stars |
| `src/arrows.js` | Arrow, star and pumpkin flight, arrow streaks, what they stick into, and pumpkin splats |
| `src/pose.js` | Arm reach for the bow and sword moves |
| `src/creature.js` | The day-to-night change, gore, snowballs, wandering and hunting, friends' copies |
| `src/creature-spring.js`, `-summer.js`, `-autumn.js`, `-winter.js`, `-bunny.js` | Each animal and what it becomes |
| `src/creature-spider.js` | The brood mother and her spiderlings, and their webs |
| `src/powerups.js` | Bolts of light, powerups, the fire trail, and the glow around a powered-up hero |
| `src/creature-kit.js` | Shapes shared by the creatures |
| `src/health.js`, `src/bars.js` | Hearts in the corner, and hit-point pips over heads |
| `src/player.js` | Movement, jumping, follow camera |
| `src/colliders.js` | Collision tests |
| `src/input.js` | Keyboard, mouse and touch |
| `src/daycycle.js` | Clock, sun and moon paths, light and sky colours |
| `src/season.js` | The four seasons: default, leaf and grass colours |
| `src/snow.js` | Falling snow, leaves and petals, and footprints |
| `src/skypanel.js` | Time controls on screen |
| `src/sky.js` | Draws the sky, sun, moon, stars, clouds and sea |
