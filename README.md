# Family tree

An interactive family chart: a fan, a left-to-right tree, a timeline and a map, all drawn from one config file.

- `family-tree/family.json` holds everything about the family: people, parents, dates, places, biographies, life journeys, photos, relatives and sources. **Almost every change is an edit to this file.**
- `family-tree/app.js` draws it. It contains no family data.
- `family-tree/map.js` is the map: the small globe on a card, and the Map page, which shows where everyone was in a year or plays one person’s life story. `family-tree/globe.js` is the globe itself. Coastlines load from jsdelivr.net, so the map needs an internet connection; the rest works without it.
- `family-tree/index.html` holds the page and its styles.
- `family-tree/photos/` holds the pictures named in the config.
- `family-tree/sources/` holds family papers that can be read in the page (for example a memoir as text).
- `family-tree/backdrop.js` renders the forest backdrop once to `forest.jpg`. The page only loads the image.

## Run it

```bash
python3 tools/serve.py 8765
```

Then open http://localhost:8765.

## Making changes (for a person or an LLM)

1. Find the person in `family.json` by `id` or `name`. Every person is one object in the `people` list.
2. Change the field (see below). Keep the file valid JSON with one-space indentation.
3. Reload the page and open that person's card to check it. Run `node --check family-tree/app.js` only if you touched `app.js`.

Common requests and where they go:

| Request | What to edit |
|---|---|
| Fix a caption, date or credit on a photo | That photo's `caption`, `date` or `credit` in the person's `photos`. The same picture can sit on several people, so search for its `src` and change each copy. |
| Someone confirms a guess | Delete the `unconfirmed` field from the photo (every copy) or from the person. Correct the caption first if the guess was wrong. |
| Mark something as a guess | Add `"unconfirmed": "what is unsure and why"` to the photo or the person. |
| Add a photo | Put the file in `photos/`, strip its metadata, then add an entry to the person's `photos`. Ten show per person, oldest first. |
| Add a brother, sister, spouse or child to a card | Add an entry to the person's `relatives`. |
| Add a fact | Edit `bio` (plain sentences), and add a `journey` step if it is a home, a school, a job or a big event. Add where the fact came from to `sources`. |
| Add an aunt, uncle or cousin | Add a new person, then list their id in the parent's `siblings` (aunt, uncle) or in that aunt's or uncle's `children` (cousin). |
| Add an ancestor | Add a new person and point to them with `father` or `mother` on their child. |
| Add a link to the Sources page | Add to `about.sources`. |

Rules of thumb: never name people in a photo from their faces, only from captions, notes or what a relative says; if a name is inferred, say so with `unconfirmed`. Living people carry `"living": true`. No street addresses, phone numbers, health or money details.

## A person in the config

```json
{
  "id": "example",
  "name": "Example Person",
  "sex": "f",
  "years": "1900–1980",
  "tagline": "Teacher · Town",
  "place": "Born Town, State. Died Other Town, State.",
  "bio": "Two to five plain sentences.\n\nA blank line starts a new paragraph.",
  "note": "A short extra line.",
  "unconfirmed": "Optional. Shown on the card as 'Not yet confirmed.' followed by this text.",
  "journey": [{ "year": 1900, "place": "Town, State", "what": "Born" }],
  "photos": [
    {
      "src": "photos/example.jpg",
      "face": "photos/example-face.jpg",
      "date": "around 1930",
      "caption": "Who is in it and where",
      "credit": "Where the picture came from",
      "unconfirmed": "Optional. What is a guess. Shows a 'Not yet confirmed' tag on the photo.",
      "cover": true
    }
  ],
  "relatives": [
    { "label": "Brother", "name": "Example Brother", "note": "One line about him", "id": "optional-id-of-someone-on-the-chart" }
  ],
  "sources": [{ "label": "Source name", "url": "https://example.com" }],
  "link": "record",
  "father": "father-id",
  "mother": "mother-id"
}
```

- `years`: `"1900–1980"`, `"born 1950"` or `"died 1946"`. The first four-digit number in a photo's `date` sets its order.
- `face` is a square crop used as the small portrait. `cover: true` picks which photo is the portrait; otherwise the oldest is used.
- `name` follows one rule: people who have died go by the name they were born with, so a wife is listed under her own family’s name; living people go by the name they use. The other name shows under it on the card. A late wife’s married name is worked out from her husband; `"married": "Johnston, later Eaton"` overrides it. `"maiden": "Lewis"` gives a living woman’s birth name, and `"maiden": "unknown"` says a listed name is a married one because the other has not been found. Leave `maiden` out when it is not known to you or not for showing.
- `link` is `record` when the tie to the next generation comes from a record, book or family account, and `lead` when it still needs checking.
- `parentSets` replaces `father`/`mother` when someone has two sets of parents (birth and adoptive): `[{ "family": "birth", "label": "Birth", "father": "...", "mother": "..." }, ...]`. The `families` block at the top of the file names the choices for the toggle. With `"toggle": false` there, as now, the choices are hidden and both sets are always drawn; set it to `true` to bring them back.
- `journey` is the person’s life in order. It holds four kinds of thing: where they lived, their schools, their jobs, and big events such as births, marriages and deaths. Leave small stories for `bio`. Each step needs `what`; leave out `year` or `place` when it is not known, and never guess one.
- A `journey` step shows on the map when its `place` is listed in the top-level `places` block. A new place needs a line there: `"Town, State": [latitude, longitude]`, north and east positive. The Map page has two sides: Everyone, which shows where each person was in the chosen year, and One person, which plays a life story ("View Life Story" on a card opens the same thing).
- Three optional fields on a `journey` step are only for the Everyone side and are never shown as facts: `"placedAt": 1970` is the year to move them there when the real date is not known; `"visit": true` means it happened there but they lived elsewhere (weddings, summers, a job in the next town); `"until": 2015` means nothing is known after that year. People with no place of their own that year are put with their husband or wife, with the child they were raising, or with their parents. Anything worked out this way is drawn as a ring, "Best guess", and anyone who cannot be placed is listed under "Not known".
- The top-level `counties` block says which `places` are in one county, or one area such as Tampa Bay. When their dots sit together on the map they count as one, as in "Palm Beach County 4"; list a new town there if it belongs with others.
- A source with `"doc": "key"` instead of `url` opens a paper from the top-level `documents` block inside the page.

## The top of the config

- `edits`: the address people can send changes to, as `mailbox` and `at`. It shows as plain text on each card, on the Sources page and under an unconfirmed photo. Remove the block to hide it.
- `root`: the id of the youngest person in the direct line. The chart opens on their parents' household, named after the two of them ("Bill & Vickie"), because that is where both sides of the family meet. Every surname a father brings into the direct line is a family of its own, worked out from the links: that father and his wife at the center, with all their children as equals. So "Johnston" is George and Cynthia with their four sons. Choose one from the menu at the top left or by address, as in `#johnston-family` or `#cogswell-family`. The same menu, the button on a card, or an id in the address, as in `#bill`, gives the "Tree of" one person instead. "See everyone" goes back to the opening view. Everything around them (partner, descendants, brothers and sisters, aunts, uncles, cousins) is worked out from the links between people.
- `"partner": "id"` and `"children": ["id"]` on a person record a spouse and children. Parents named in `father` and `mother` are linked to their children already. They are people in the list like anyone else.
- `"siblings": ["id"]` on a person records brothers and sisters who share their parents, so the parents need not be repeated on each one; each sibling's own `"children": ["id"]` gives the cousins. For a parent with `parentSets`, put `siblings` inside the set they belong to, so they follow the birth/adoptive toggle. They are not counted as ancestors.
- `"placedAt": 1960` puts one of them near that year on the timeline when the birth year is not known (drawn faintly, never shown as a date). Leave `sex` out if no source says; the marker is then a diamond.
- `about.sources`: links for the Sources page. `{ "label", "url", "note", "group" }`; `group` gives the heading they are listed under and `note` is a line of explanation. The other entries under `about` (`stillToFind`, `gentleJohnstons`, `openQuestions`) are notes for whoever edits the file and are not shown on the page.
- `title`, `dedication`, `chart.layout` (`fan`, `tree`, `timeline` or `map`) set the heading and the opening view.
