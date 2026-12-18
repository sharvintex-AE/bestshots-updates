# BEST SHOTS updates

Website and updates panel for BEST SHOTS: a one-page interactive site for a photo and film studio.

## What's on the page

- **Hero**: a slideshow inside a camera viewfinder, with a running REC timecode and a focus box that follows the mouse. Click the thumbnails to switch shots.
- **Selected work**: a gallery you can filter by category. Click a photo to open the full-screen viewer, then use the arrow keys, the buttons or a swipe to move through the photos.
- **What we shoot**: a list of services. Hover over one to preview its photo, or click it for details and a "Book" shortcut.
- **Before / after**: drag the handle to compare a raw file with the graded edit.
- **Packages**: tabs for Photo, Video, and Photo + video. "Choose" fills in the booking form.
- **BEST SHOTS updates**: the updates panel, with search, tag filters and a "New" badge on posts from the last 14 days.
- **Book a shoot**: a checked form that writes the enquiry for you, then opens it in WhatsApp or lets you copy it.

## Editing content

Everything the page shows is in `js/data.js`. You don't need a build step:

- `contact`: your WhatsApp number, email, phone, Instagram, YouTube and city. Empty fields stay hidden. With no WhatsApp number set, the button opens WhatsApp and the visitor picks the chat.
- `hero`, `gallery`, `services`, `compare`: image paths and captions.
- `packages`: the names, prices and what's included. **The prices are samples.**
- `updates`: the updates feed, newest first. **The entries are samples.**
- `showSampleNotes`: set it to `false` after you add your real prices and updates. This hides the "Sample ..." lines.

## Images

The files in `images/` are generated placeholders (bokeh and silhouettes), not real work. To use your own photos, either replace a file and keep its name, or add new files and update their paths in `js/data.js`. Landscape JPEGs about 1600px wide work well.

`tools/make-placeholders.py` regenerates the placeholders: `python3 tools/make-placeholders.py images`.

## Run locally

```
python3 -m http.server 8000
```

Then open http://localhost:8000. You can also host the folder as is on any static host, such as GitHub Pages, Netlify or Cloudflare Pages.
