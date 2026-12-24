# Family tree

An interactive ancestor chart: a fan, a left-to-right tree and a timeline, all drawn from one config file.

- `family-tree/family.json` holds everything about the family: people, parents, dates, places, biographies, life journeys, photos and sources.
- `family-tree/app.js` draws it. It contains no family data.
- `family-tree/photos/` holds portraits named in the config.
- `family-tree/backdrop.js` renders the forest backdrop once to `forest.jpg`. The page only loads the image.

## Run it

```bash
python3 tools/serve.py 8765
```

Then open http://localhost:8765.

## A person in the config

```json
{
  "id": "example",
  "name": "Example Person",
  "sex": "f",
  "years": "1900–1980",
  "place": "Born Town, State. Died Other Town, State.",
  "bio": "Two to five plain sentences.",
  "journey": [{ "year": 1900, "place": "Town, State", "what": "Born" }],
  "photo": "photos/example.jpg",
  "photoCredit": "Where the picture came from",
  "sources": [{ "label": "Source name", "url": "https://example.com" }],
  "link": "record",
  "father": "father-id",
  "mother": "mother-id"
}
```

`link` is `record` when the tie to the next generation comes from a record, book or family account, and `lead` when it still needs checking. Living people carry `"living": true` and are shown by name only.
