# Pen from the Northwest

Children's book illustration site and family journal: **https://penfromthenorthwest.com**

## Pages

| File | What it is |
|---|---|
| `index.html` | Home page: beach photos that gain color, services, newest journal stories, contact |
| `blog.html` | Journal: story cards, reading view, member sign-in and writing |

## Code

| File | Role |
|---|---|
| `js/intro.js` | Home page opening scenes and typed lines |
| `js/home.js` | Newest stories on the home page |
| `js/blog.js` | Sign-in (expires after 12 hours), posting, picture upload, story list |
| `js/format.js` | Cleans stored and pasted HTML before it is shown or saved |
| `js/cover.js` | Card covers and dates shared by both pages |
| `js/suggest.js` | Book cover and link suggestions from [Open Library](https://openlibrary.org) |
| `css/blog.css`, `css/home.css` | Styles (the home page uses both) |

The API is a Firebase Cloud Function kept in the `backend-firebase` repository.

## Working on it

The live site is served from the **`gh-pages`** branch with GitHub Pages; pushing publishes it.

```sh
git switch gh-pages
python -m http.server 8000   # then open http://localhost:8000
```

The API accepts requests only from the live domain, so stories do not load locally.

After changing a CSS or JS file, raise the `?v=` number wherever that file is referenced,
so browsers do not mix old files with new pages.

## Pictures

Artwork and photos belong to their creators and are not licensed for reuse.
