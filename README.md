# Company search

Find a company by its name, old name or company number, even when it's misspelt. Built as a take-home project over a list of 600 made-up companies.

## Run it

You need Node 20 or newer. There is nothing to install.

```
npm start    # http://localhost:4173
npm test
```

Opening `index.html` by double-clicking won't work, because browsers don't let a local file load the CSV.

## How it fits together

```
data/companies.csv  ->  src/data.js  ->  src/search.js  ->  src/app.js  ->  page
                        read the CSV     find and rank      draw results
                                         (uses src/text.js to compare words)
```

- `src/data.js` turns the CSV into company records, and stops with a clear error if a column is missing.
- `src/text.js` cleans up text and measures how alike two words are.
- `src/search.js` is the search engine. It never touches the page, so the tests run the same code as the browser.
- `src/app.js` draws the page and keeps the search in the web address, so a search can be shared.

The site is plain files with no server and no build step. To update the companies, replace the CSV.

## One search, start to finish

Someone types `wasundara chemicals pvt ltd`:

1. "pvt ltd" is recognised as a legal ending and set aside. It only helps to settle ties.
2. "chemicals" is a known word. "wasundara" isn't, so it is compared with every known word by sound (w = v, th = t) and by the number of letters that differ. "Vasundhra" is the closest.
3. Each company is scored on its current name and on its old name, and the better score counts. A company must match every word.
4. Five companies are called Vasundhra Chemicals Private Limited, so they appear as one group with their numbers, states and dates side by side.
5. The page says it read "wasundara" as "Vasundhra".

## Decisions

- **Same-name companies are grouped.** 132 names in the list belong to more than one company, so a name alone can't identify one. If a search or filter leaves only one on screen, a link says how many others share its name.
- **Old-name matches are labelled.** 53 of the 90 old names are also another company's current name, so a search can rightly find both.
- **Guesses are always admitted.** Corrected spellings, dropped words and near-miss company numbers are stated above the results. "Tata Steels" says that nothing matches "Tata".
- **An exact word beats a guess.** Spelling correction only starts when no known word matches what was typed.
- **Short words get less forgiveness.** Words under four letters must match as typed, because one letter changes their meaning.
- **The search runs in the browser.** With 600 companies it takes a few milliseconds. For millions, the same rules would move to a search server such as OpenSearch or Postgres with trigram indexes.

## What the tests cover

- Every company is found by its name, old name and number.
- Every company number is still found with one wrong character, at four positions.
- About 10,600 generated misspellings: a missing, swapped, doubled or wrong letter at each inner position of each company's first word.
- Results never disappear while a full name is being typed.
- Well-known names that aren't in the list, such as Reliance and Infosys, aren't passed off as matches.
- Empty, very long and nonsense input.

## Limits

- It doesn't know cities, only the ten states in the list.
- It doesn't read Hindi or other Indian scripts.
- There is no company page to open, because the list has no more details than the results already show.
