/* BEST SHOTS site content.
   Edit this file to change what the site shows: no build step needed.
   Images live in /images. Swap a file (same name) or point "src" at a new one. */

window.SITE = {
  contact: {
    // WhatsApp number with country code, digits only, e.g. "919876543210".
    // Leave empty and the booking button opens WhatsApp so the visitor picks the chat.
    whatsapp: "",
    email: "",       // e.g. "hello@yourstudio.com" (hidden while empty)
    phone: "",       // shown in the footer when set
    instagram: "",   // full URL, e.g. "https://instagram.com/yourhandle"
    youtube: "",     // full URL
    city: ""         // e.g. "Bengaluru"; shown in the footer when set
  },
  currency: "₹",
  // Shows the small "sample content" lines next to prices and updates.
  // Set to false once you have put in your real packages and updates.
  showSampleNotes: true,

  hero: [
    { src: "images/wedding-1.jpg", label: "Wedding night, fairy lights" },
    { src: "images/events-1.jpg",  label: "Stage show, live coverage" },
    { src: "images/makeup-1.jpg",  label: "Bridal makeup portrait" },
    { src: "images/promo-1.jpg",   label: "City promo, after dark" }
  ],

  services: [
    { id: "weddings",  name: "Weddings",          img: "images/wedding-2.jpg",
      text: "Candid photos and a cinematic film of the whole day, from getting ready to the last dance.",
      gets: ["Candid + family photos", "Highlight film", "Reels for the couple"] },
    { id: "portraits", name: "Portraits",         img: "images/portrait-1.jpg",
      text: "Studio or outdoor sessions with lighting and posing direction, so you never wonder what to do with your hands.",
      gets: ["Posing guidance", "Graded edits", "Print-ready files"] },
    { id: "makeup",    name: "Makeup & bridal",   img: "images/makeup-1.jpg",
      text: "Close-up beauty work for makeup artists and brides: skin, detail and colour kept true.",
      gets: ["Before/after sets", "Detail close-ups", "Portfolio reels"] },
    { id: "events",    name: "Events & stage",    img: "images/events-2.jpg",
      text: "Concerts, launches and celebrations covered with fast, low-light shooting and quick delivery.",
      gets: ["Multi-camera coverage", "Same-week edits", "Social cut-downs"] },
    { id: "promos",    name: "Promos & reels",    img: "images/promo-2.jpg",
      text: "Short vertical edits and promo films for brands, artists and creators, scripted or run-and-gun.",
      gets: ["Concept + shot list", "Vertical edits", "Captions + music"] }
  ],

  // cat must match one of the service ids above.
  gallery: [
    { src: "images/wedding-1.jpg",  cat: "weddings",  title: "First dance under the lights" },
    { src: "images/portrait-1.jpg", cat: "portraits", title: "Teal and tungsten" },
    { src: "images/events-1.jpg",   cat: "events",    title: "Front row, full volume" },
    { src: "images/makeup-1.jpg",   cat: "makeup",    title: "Rose-lit bridal look" },
    { src: "images/promo-1.jpg",    cat: "promos",    title: "Skyline promo, blue hour" },
    { src: "images/wedding-2.jpg",  cat: "weddings",  title: "The quiet moment" },
    { src: "images/portrait-2.jpg", cat: "portraits", title: "Window glow" },
    { src: "images/events-2.jpg",   cat: "events",    title: "Spotlight entry" },
    { src: "images/makeup-2.jpg",   cat: "makeup",    title: "Evening glam" },
    { src: "images/promo-2.jpg",    cat: "promos",    title: "Rooftop launch reel" },
    { src: "images/wedding-3.jpg",  cat: "weddings",  title: "Reception, golden hour" },
    { src: "images/portrait-3.jpg", cat: "portraits", title: "Night portrait, cool key" },
    { src: "images/events-3.jpg",   cat: "events",    title: "Haze and beams" },
    { src: "images/promo-3.jpg",    cat: "promos",    title: "Neon bokeh title card" }
  ],

  compare: {
    before: "images/before.jpg",
    after: "images/after.jpg",
    beforeLabel: "Straight off the camera",
    afterLabel: "Graded by BEST SHOTS"
  },

  // Sample prices: replace with your own.
  packages: {
    photo: [
      { name: "Mini session", price: 6000,  hours: "2 hours",  items: ["40 edited photos", "1 location", "Online gallery"] },
      { name: "Half day",     price: 18000, hours: "5 hours",  items: ["150 edited photos", "2 locations", "Online gallery", "10 retouched portraits"], pick: true },
      { name: "Full day",     price: 35000, hours: "10 hours", items: ["400 edited photos", "Second shooter", "Printed album", "Online gallery"] }
    ],
    video: [
      { name: "Reel pack",      price: 9000,  hours: "1 shoot",  items: ["3 vertical reels", "Music + captions", "2 rounds of changes"] },
      { name: "Highlight film", price: 28000, hours: "1 day",    items: ["4 to 6 minute film", "2 reels", "Colour grade", "Licensed music"], pick: true },
      { name: "Full film",      price: 60000, hours: "2 days",   items: ["20 to 30 minute film", "Highlight film", "4 reels", "Drone shots"] }
    ],
    combo: [
      { name: "Portrait + reel",     price: 12000, hours: "3 hours", items: ["60 edited photos", "1 vertical reel", "Posing + makeup coordination"] },
      { name: "Wedding photo + film", price: 85000, hours: "2 days", items: ["500 edited photos", "Highlight + full film", "Album", "4 reels"], pick: true },
      { name: "Brand promo",         price: 40000, hours: "1 day",   items: ["30 product photos", "30 second ad", "3 cut-downs"] }
    ]
  },

  // The BEST SHOTS updates panel. Newest first. Sample entries: replace with yours.
  updates: [
    { date: "2026-12-12", tag: "Bookings", title: "January weekends are open",
      text: "Saturday and Sunday slots for January portrait and reel shoots can be booked from today." },
    { date: "2026-12-05", tag: "New work", title: "Winter wedding films added",
      text: "Three new highlight films and their stills are now in the Weddings section of the gallery." },
    { date: "2026-11-27", tag: "Studio", title: "Makeup and posing sessions",
      text: "A combined session with makeup, posing direction and a graded portrait set, shot in the studio." },
    { date: "2026-11-18", tag: "Offers", title: "Reel pack for small brands",
      text: "Three vertical reels from one shoot, with music and captions, for shops and creators starting out." },
    { date: "2026-11-02", tag: "Behind the scenes", title: "How we grade night portraits",
      text: "A short walkthrough of the before and after you can drag on this page: lifted blacks out, warm key in." }
  ]
};
