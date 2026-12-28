import { auth } from "../lib/auth.js";
import { env } from "../config/env.js";
import { User } from "../modules/users/user.model.js";
import { Category } from "../modules/categories/category.model.js";
import { Listing } from "../modules/listings/listing.model.js";
import { Order } from "../modules/orders/order.model.js";
import { Payment } from "../modules/payments/payment.model.js";
import { Review } from "../modules/reviews/review.model.js";
import { SellerApplication } from "../modules/seller/seller.model.js";
import { Notification } from "../modules/notifications/notification.model.js";
import { recalculateSellerRating } from "../modules/reviews/review.service.js";

/* --------------------------------- Date helpers --------------------------------- */
const daysAgo = (days, hour = 11, minute = 20) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, minute, 0, 0);
  return d;
};
const monthsAgo = (months, day = 12, hour = 12, minute = 0) => {
  const d = new Date();
  const target = new Date(d.getFullYear(), d.getMonth() - months, Math.min(day, 27), hour, minute, 0, 0);
  // Never place seeded timestamps in the future when today's date is earlier than `day`.
  if (target > d) target.setMonth(target.getMonth() - 1);
  return target;
};
const addMinutes = (date, minutes) => new Date(date.getTime() + minutes * 60 * 1000);
const addDays = (date, days) => new Date(date.getTime() + days * 24 * 60 * 60 * 1000);

async function backdate(Model, id, createdAt, updatedAt = createdAt) {
  await Model.collection.updateOne({ _id: id }, { $set: { createdAt, updatedAt } });
}

/* --------------------------------- Seed data --------------------------------- */
const CATEGORIES = [
  {
    name: "Electronics",
    slug: "electronics",
    image: "/images/seed/category-electronics.jpg",
    description: "Phones, laptops, cameras, audio gear and smart gadgets from verified sellers.",
  },
  {
    name: "Vehicles",
    slug: "vehicles",
    image: "/images/seed/category-vehicles.jpg",
    description: "Motorcycles, bicycles and well-maintained rides ready for a new owner.",
  },
  {
    name: "Fashion & Beauty",
    slug: "fashion-beauty",
    image: "/images/seed/category-fashion.jpg",
    description: "Clothing, footwear, accessories and timeless pieces for every style.",
  },
  {
    name: "Home & Living",
    slug: "home-living",
    image: "/images/seed/category-home.jpg",
    description: "Furniture, kitchenware and decor that make a house feel like home.",
  },
  {
    name: "Sports & Outdoors",
    slug: "sports-outdoors",
    image: "/images/seed/category-sports.jpg",
    description: "Fitness equipment, rackets, cycles and outdoor essentials.",
  },
  {
    name: "Books & Hobbies",
    slug: "books-hobbies",
    image: "/images/seed/category-books.jpg",
    description: "Pre-loved books, study materials and hobby kits with plenty of life left.",
  },
  {
    name: "Baby & Kids",
    slug: "baby-kids",
    image: "/images/seed/category-baby.jpg",
    description: "Strollers, toys, kidswear and gear for your little ones.",
  },
  {
    name: "Music & Instruments",
    slug: "music-instruments",
    image: "/images/seed/category-music.jpg",
    description: "Guitars, keyboards and audio equipment for beginners and pros.",
  },
];

const USERS = [
  {
    key: "admin",
    name: "Bechedaw Admin",
    email: env.seed.adminEmail,
    password: env.seed.adminPassword,
    role: "admin",
    sellerStatus: null,
    profileImage: "/images/seed/avatar-admin.svg",
    phone: "+8801700000000",
    address: "Bechedaw HQ, Gulshan 1, Dhaka",
    joinedMonthsAgo: 8,
  },
  {
    key: "seller1",
    name: "Tanvir Ahmed",
    email: "seller@bechedaw.com",
    password: env.seed.demoPassword,
    role: "seller",
    sellerStatus: "approved",
    businessName: "Tanvir Tech Mart",
    businessDescription:
      "Authentic pre-owned and like-new electronics from Dhaka, personally inspected and tested before every handover. 400+ happy customers since 2021.",
    profileImage: "/images/seed/avatar-tanvir.svg",
    phone: "+8801711223344",
    address: "Shop 14, Bashundhara City, Panthapath, Dhaka",
    joinedMonthsAgo: 5,
  },
  {
    key: "seller2",
    name: "Farzana Rahman",
    email: "seller2@bechedaw.com",
    password: env.seed.demoPassword,
    role: "seller",
    sellerStatus: "approved",
    businessName: "Farzana's Closet & Home",
    businessDescription:
      "Curated fashion, home decor and lifestyle finds sourced directly from local artisans and trusted brands. Based in Sylhet, delivering nationwide.",
    profileImage: "/images/seed/avatar-farzana.svg",
    phone: "+8801811334455",
    address: "Zindabazar, Sylhet Sadar, Sylhet",
    joinedMonthsAgo: 4,
  },
  {
    key: "buyer1",
    name: "Nusrat Jahan",
    email: "buyer@bechedaw.com",
    password: env.seed.demoPassword,
    role: "user",
    sellerStatus: null,
    profileImage: "/images/seed/avatar-nusrat.svg",
    phone: "+8801912345678",
    address: "House 12 (4th Floor), Road 7, Dhanmondi, Dhaka 1205",
    joinedMonthsAgo: 5,
  },
  {
    key: "buyer2",
    name: "Rahim Uddin",
    email: "rahim@bechedaw.com",
    password: env.seed.demoPassword,
    role: "user",
    sellerStatus: null,
    profileImage: "/images/seed/avatar-rahim.svg",
    phone: "+8801612345678",
    address: "Flat 3B, Lane 2, Khulshi, Chattogram 4225",
    joinedMonthsAgo: 4,
  },
  {
    key: "applicant",
    name: "Sadia Islam",
    email: "applicant@bechedaw.com",
    password: env.seed.demoPassword,
    role: "seller",
    sellerStatus: "pending",
    businessName: "Sadia Handmade Studio",
    businessDescription:
      "Handmade crochet bags, embroidery and personalised gifts made by a team of six women artisans in Rajshahi.",
    profileImage: "/images/seed/avatar-sadia.svg",
    phone: "+8801512345678",
    address: "Shaheb Bazar, Rajshahi",
    joinedMonthsAgo: 0,
  },
  {
    key: "rejected",
    name: "Kamal Hossain",
    email: "rejected@bechedaw.com",
    password: env.seed.demoPassword,
    role: "user",
    sellerStatus: "rejected",
    profileImage: "/images/seed/avatar-kamal.svg",
    phone: "+8801312345678",
    address: "Agrabad, Chattogram",
    joinedMonthsAgo: 2,
  },
];

const S1 = "seller1";
const S2 = "seller2";

/**
 * status: approved | pending | rejected | sold
 * `sold` listings are used by seeded orders; never set them approved directly.
 */
const LISTINGS = [
  {
    key: "macbook", title: 'MacBook Air M2 13" (8GB / 256GB SSD)', price: 98000, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S1, status: "approved", isFeatured: true, views: 342,
    images: ["/images/seed/product-macbook.jpg"], ageMonths: 2,
    description:
      "Barely used MacBook Air M2 in Midnight finish. Battery cycle count is only 41, AppleCare coverage active until next year, and the 35W dual USB-C adapter plus original box are included. Perfect for students, designers and remote workers. No dents or scratches, fully reset and ready for a new owner.",
  },
  {
    key: "iphone", title: "iPhone 14 Pro 256GB — Deep Purple", price: 92500, category: "electronics",
    condition: "used", location: "Dhaka", seller: S1, status: "approved", isFeatured: true, views: 412,
    images: ["/images/seed/product-iphone.jpg"], ageMonths: 3,
    description:
      "Factory unlocked iPhone 14 Pro with 256GB storage. Battery health is 91%, Face ID works perfectly and all cameras are original. Comes with a premium case and a tempered glass already applied. Minor hairline mark on the frame shown in photos; the screen is flawless.",
  },
  {
    key: "headphones", title: "Sony WH-1000XM5 Wireless Headphones", price: 26500, category: "electronics",
    condition: "like-new", location: "Chattogram", seller: S2, status: "approved", isFeatured: true, views: 236,
    images: ["/images/seed/product-headphones.jpg"], ageMonths: 2,
    description:
      "Industry-leading noise cancelling headphones bought five months ago and used indoors only. Earpads are clean and fresh, hinge is solid, and battery lasts through long-haul flights. Includes original carrying case, 3.5mm cable and USB-C charger.",
  },
  {
    key: "tv", title: 'Samsung 55" Crystal UHD 4K Smart TV', price: 58000, category: "electronics",
    condition: "used", location: "Sylhet", seller: S2, status: "approved", isFeatured: false, views: 153,
    images: ["/images/seed/product-tv.jpg"], ageMonths: 4,
    description:
      "55-inch Crystal UHD smart TV with built-in WiFi, Netflix, YouTube and Prime Video. Panel is spotless with no dead pixels or lines. Selling because we are relocating. Wall mount bracket and remote included; demo available before purchase.",
  },
  {
    key: "camera", title: "Canon EOS 250D DSLR with 18-55mm Lens", price: 48000, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 187,
    images: ["/images/seed/product-camera.jpg"], ageMonths: 3,
    description:
      "Ideal first DSLR camera for photography enthusiasts and content creators. Shutter count under 6,000, 4K video recording, flip touchscreen and clean sensor. Includes 18-55mm kit lens, battery, charger, strap and a padded shoulder bag.",
  },
  {
    key: "hornet", title: "Honda CB Hornet 160R 2020 — Single Owner", price: 165000, category: "vehicles",
    condition: "used", location: "Dhaka", seller: S2, status: "approved", isFeatured: true, views: 520,
    images: ["/images/seed/product-hornet.jpg"], ageMonths: 4,
    description:
      "Well-maintained Honda CB Hornet 160R registered in 2020. Complete servicing history, new tyres, chain and sprocket replaced last month. All documents up to date, tax token valid, and ownership is clean and transferable. Serious buyers can inspect in Dhanmondi.",
  },
  {
    key: "fzs", title: "Yamaha FZS FI V3 2021 — 18,000 km", price: 178000, category: "vehicles",
    condition: "used", location: "Rajshahi", seller: S1, status: "approved", isFeatured: false, views: 291,
    images: ["/images/seed/product-fzs.jpg"], ageMonths: 5,
    description:
      "Single-hand used Yamaha FZS FI V3 with only 18,000 km on the odometer. Engine is silky smooth, fuel injection gives excellent mileage, and all original papers are available. Recently serviced with fresh engine oil, new brake pads and a new battery.",
  },
  {
    key: "bicycle", title: "Giant Escape 3 City Bicycle — Size M", price: 28500, category: "sports-outdoors",
    condition: "like-new", location: "Khulna", seller: S2, status: "approved", isFeatured: false, views: 108,
    images: ["/images/seed/product-bicycle.jpg"], ageMonths: 2,
    description:
      "Lightweight aluminium hybrid bike for daily commuting and weekend rides. 21-speed Shimano gears shift crisply and the disc brakes are strong. Frame size M suits riders around 5'7\" to 5'11\". Includes a cycle stand, bottle cage and cable lock.",
  },
  {
    key: "teaset", title: "Vintage Ceramic Tea Set — 17 Pieces", price: 3200, category: "home-living",
    condition: "used", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 64,
    images: ["/images/seed/product-teaset.jpg"], ageMonths: 3,
    description:
      "Beautiful hand-painted 17-piece ceramic tea set inherited from a family collection. Includes 6 cups, 6 saucers, teapot, sugar pot, milk jug and serving tray. No chips or cracks. Lovely for afternoon tea or as a thoughtful gift.",
  },
  {
    key: "desk", title: "Scandinavian Study Desk with Drawer", price: 12500, category: "home-living",
    condition: "like-new", location: "Dhaka", seller: S2, status: "approved", isFeatured: true, views: 176,
    images: ["/images/seed/product-desk.jpg"], ageMonths: 1,
    description:
      "Minimal solid-wood study desk in natural oak finish, 120cm wide with a deep pull-out drawer. Sturdy enough for dual monitors and perfect for work-from-home setups. Only used for six months and kept in a smoke-free room. Easy to disassemble for transport.",
  },
  {
    key: "sofa", title: "3-Seater Fabric Sofa — Charcoal Grey", price: 24000, category: "home-living",
    condition: "used", location: "Chattogram", seller: S1, status: "approved", isFeatured: false, views: 139,
    images: ["/images/seed/product-sofa.jpg"], ageMonths: 5,
    description:
      "Comfortable three-seater sofa with high-density foam cushions and stain-resistant charcoal fabric. Professionally dry-cleaned last week; frame is solid with no sagging. Covers are removable and washable. Pickup from Khulshi or delivery can be arranged at buyer's cost.",
  },
  {
    key: "saree", title: "ARONG Handloom Jamdani Saree — Navy Blue", price: 8500, category: "fashion-beauty",
    condition: "new", location: "Dhaka", seller: S2, status: "approved", isFeatured: true, views: 356,
    images: ["/images/seed/product-saree.jpg"], ageMonths: 1,
    description:
      "Authentic half-silk Jamdani saree with intricate navy blue and silver woven motifs, handwoven by tangail weavers. Unstitched, brand new with tag and blouse piece included. Lightweight and elegant for weddings, Pohela Boishakh and festive gatherings.",
  },
  {
    key: "jacket", title: "Genuine Leather Biker Jacket — L", price: 7800, category: "fashion-beauty",
    condition: "like-new", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 127,
    images: ["/images/seed/product-jacket.jpg"], ageMonths: 3,
    description:
      "Classic black genuine leather biker jacket in size L. YKK zippers work smoothly, quilted lining is intact and the leather has a rich natural patina. Worn only a handful of times. Measurements: chest 44 inches, length 26 inches, sleeve 25 inches.",
  },
  {
    key: "shoes", title: "Nike Air Zoom Pegasus 40 — UK 9", price: 9200, category: "fashion-beauty",
    condition: "like-new", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 219,
    images: ["/images/seed/product-shoes.jpg"], ageMonths: 2,
    description:
      "Responsive daily running shoes with React foam midsole. UK size 9 / EU 44, true to size. Used for about 30 km on a treadmill only, soles show minimal wear. Original box and spare laces included. Cleaned and deodorised before listing.",
  },
  {
    key: "dress", title: "Pastel Embroidered Three-Piece Set", price: 4600, category: "fashion-beauty",
    condition: "new", location: "Sylhet", seller: S1, status: "approved", isFeatured: false, views: 94,
    images: ["/images/seed/product-dress.jpg"], ageMonths: 2,
    description:
      "Brand new unstitched three-piece set in soft pastel pink with delicate thread embroidery on the dupatta and neckline. Cotton-blend fabric is breathable and comfortable for all-day wear. Includes kameez, salwar and dupatta. Size can be stitched up to XL.",
  },
  {
    key: "tennis", title: "Wilson Pro Staff Tennis Racket + Cover", price: 14500, category: "sports-outdoors",
    condition: "like-new", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 81,
    images: ["/images/seed/product-tennis.jpg"], ageMonths: 3,
    description:
      "Wilson Pro Staff 97L racket with a fresh overgrip and recently restrung synthetic gut at 52 lbs. Only played two seasons of friendly doubles. Grip size 4 3/8. Comes with the original padded cover. Great control and feel for intermediate players.",
  },
  {
    key: "dumbbell", title: "Adjustable Dumbbell Set — 20kg Pair", price: 8600, category: "sports-outdoors",
    condition: "used", location: "Chattogram", seller: S1, status: "approved", isFeatured: false, views: 103,
    images: ["/images/seed/product-dumbbell.jpg"], ageMonths: 4,
    description:
      "Pair of adjustable dumbbells with chrome bars, spinlock collars and weight plates totalling 20kg. Plates have light cosmetic wear but no cracks; collars thread smoothly. Ideal for home workouts when space is limited. Pickup from Agrabad or pack-and-courier at buyer's cost.",
  },
  {
    key: "books", title: "Atomic Habits + Deep Work — Paperback Bundle", price: 850, category: "books-hobbies",
    condition: "like-new", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 152,
    images: ["/images/seed/product-books.jpg"], ageMonths: 1,
    description:
      "Two modern productivity classics in excellent condition: Atomic Habits by James Clear and Deep Work by Cal Newport. Crisp pages, no highlighting, notes or dog-ears. Both are original paperback editions. Sold together as a bundle — perfect for a new year reset.",
  },
  {
    key: "ielts", title: "Cambridge IELTS 10–18 Complete Book Set", price: 1650, category: "books-hobbies",
    condition: "used", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 177,
    images: ["/images/seed/product-ielts.jpg"], ageMonths: 2,
    description:
      "Complete Cambridge IELTS practice test collection covering books 10 through 18 with answer keys. Some pencil annotations remain in books 10 and 11 (easily erased), the rest are clean. Great value for anyone preparing for Academic or General Training modules.",
  },
  {
    key: "guitar", title: "Yamaha F310 Acoustic Guitar with Padded Bag", price: 12500, category: "music-instruments",
    condition: "like-new", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 128,
    images: ["/images/seed/product-guitar.jpg"], ageMonths: 2,
    description:
      "Yamaha F310 dreadnought acoustic guitar with warm, balanced tone and low action that is easy on the fingers. Recently set up with new strings. Comes with padded gig bag, capo, strap, picks and a clip-on tuner. Ideal for beginners and casual players.",
  },
  {
    key: "keyboard", title: "Casio CT-S300 61-Key Keyboard", price: 17500, category: "music-instruments",
    condition: "used", location: "Chattogram", seller: S1, status: "approved", isFeatured: false, views: 89,
    images: ["/images/seed/product-keyboard.jpg"], ageMonths: 4,
    description:
      "Compact 61-key portable keyboard with 400 tones, 77 rhythms and built-in lesson modes. All keys and buttons work perfectly; only a tiny cosmetic scuff on the top-left corner. Includes sustain pedal, music rest and original power adapter. Battery compartment works too.",
  },
  {
    key: "stroller", title: "3-in-1 Convertible Baby Stroller — Grey", price: 13800, category: "baby-kids",
    condition: "like-new", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 72,
    images: ["/images/seed/product-stroller.jpg"], ageMonths: 2,
    description:
      "Three-in-one stroller that converts from newborn bassinet to toddler seat and car-seat carrier mode. Five-point harness, adjustable canopy, storage basket and one-hand fold. Used for one year with a single child, thoroughly cleaned and sanitised. All adapters included.",
  },
  {
    key: "toys", title: "Wooden Montessori Learning Toy Bundle", price: 2400, category: "baby-kids",
    condition: "new", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 68,
    images: ["/images/seed/product-toys.jpg"], ageMonths: 1,
    description:
      "Thoughtfully selected wooden Montessori bundle for ages 2–4: shape sorter, stacking rings, rainbow abacus and lacing beads. Smooth, child-safe water-based paint with rounded edges. A lovely screen-free gift for toddlers; boxed and ready for delivery.",
  },
  {
    key: "wallet", title: "Handmade Full-Grain Leather Wallet", price: 1350, category: "fashion-beauty",
    condition: "new", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 47,
    images: ["/images/seed/product-wallet.jpg"], ageMonths: 0,
    description:
      "Compact bifold wallet handcrafted from full-grain vegetable-tanned leather that ages beautifully. Six card slots, two hidden pockets and a full-length note compartment. Hand-stitched with waxed thread. Brand new, never used — a perfect everyday or gift option.",
  },
  {
    key: "xbox", title: "Xbox Series S 512GB with One Controller", price: 52000, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S1, status: "pending", isFeatured: false, views: 0,
    images: ["/images/seed/product-xbox.jpg"], ageMonths: 0,
    description:
      "Next-gen digital console in excellent condition with one wireless controller and all original cables. Runs quietly and stays cool even during long sessions. Bought last year but barely used due to work schedule. HDMI cable and original box included. Awaiting admin approval.",
  },
  {
    key: "dining", title: "6-Seater Solid Wood Dining Table Set", price: 45000, category: "home-living",
    condition: "used", location: "Narayanganj", seller: S2, status: "pending", isFeatured: false, views: 0,
    images: ["/images/seed/product-dining.jpg"], ageMonths: 0,
    description:
      "Sturdy six-seater dining set crafted from seasoned Mahogany wood with a warm walnut polish. Table has minor surface marks from regular family use; chairs are solid with no wobble. Cushions are new. Local delivery within Narayanganj possible. Awaiting admin approval.",
  },
  {
    key: "oneplus", title: "OnePlus 11 5G 16GB / 256GB — Eternal Green", price: 64000, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S1, status: "pending", isFeatured: false, views: 0,
    images: ["/images/seed/product-oneplus.jpg"], ageMonths: 0,
    description:
      "Flagship OnePlus 11 with Snapdragon 8 Gen 2, 16GB RAM and 256GB storage. 120Hz AMOLED display, Hasselblad triple camera and 100W fast charging. Purchased officially in Bangladesh with box and 80W charger. Flawless condition, applied case since day one. Awaiting approval.",
  },
  {
    key: "sunglasses", title: "Ray-Ban Aviator Sunglasses — Gold / Green", price: 6800, category: "fashion-beauty",
    condition: "used", location: "Dhaka", seller: S2, status: "rejected", isFeatured: false, views: 0,
    images: ["/images/seed/product-sunglasses.jpg"], ageMonths: 0,
    rejectionReason: "Please add clearer close-up photos showing the lens and frame markings so buyers can verify authenticity.",
    description:
      "Classic Ray-Ban Aviator with gold frame and G-15 green lenses. Lenses have no scratches and the frame is straight. Comes with a hard case and cleaning cloth. Listing needs clearer close-up photos of the markings before it can go live.",
  },
  {
    key: "dell", title: "Dell Inspiron 15 3511 — i5 11th Gen / 16GB / 512GB", price: 46500, category: "electronics",
    condition: "used", location: "Dhaka", seller: S1, status: "sold", isFeatured: false, views: 268,
    images: ["/images/seed/product-dell.jpg"], ageMonths: 5,
    description:
      "Reliable everyday laptop upgraded to 16GB RAM and a 512GB NVMe SSD. 15.6-inch Full HD display, 11th Gen Core i5, backlit keyboard and good battery backup. Freshly serviced and ready for office, university or freelancing work. Includes original charger.",
  },
  {
    key: "redmi", title: "Xiaomi Redmi Note 12 Pro 5G — 8/256GB", price: 22500, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S2, status: "sold", isFeatured: false, views: 231,
    images: ["/images/seed/product-redmi.jpg"], ageMonths: 5,
    description:
      "Redmi Note 12 Pro 5G with 8GB RAM and 256GB storage in Glacier Blue. 108MP camera, 120Hz AMOLED screen and 67W turbo charging. Phone is in pristine condition with no scratches and battery is excellent. Includes box, charger and a clear case.",
  },
  {
    key: "enfield", title: "Royal Enfield Classic 350 2019 — Stealth Black", price: 295000, category: "vehicles",
    condition: "used", location: "Dhaka", seller: S2, status: "sold", isFeatured: false, views: 489,
    images: ["/images/seed/product-enfield.jpg"], ageMonths: 4,
    description:
      "Immaculately maintained Royal Enfield Classic 350 in Stealth Black with genuine company fitted accessories. Thumping engine, new battery and fresh tyres. All ownership documents are clear and ready for transfer. A head-turner for weekend highway rides.",
  },
  {
    key: "drawer", title: "IKEA Alex Drawer Unit on Casters — White", price: 9500, category: "home-living",
    condition: "used", location: "Dhaka", seller: S1, status: "sold", isFeatured: false, views: 121,
    images: ["/images/seed/product-drawer.jpg"], ageMonths: 3,
    description:
      "Popular IKEA Alex drawer unit with six spacious drawers on smooth casters. Sturdy, fully assembled and clean inside out. Paint is in great shape with only tiny scuffs at the base. Great for makeup, stationery or study supplies. Pickup from Dhanmondi.",
  },
  {
    key: "controller", title: "PS5 DualSense Wireless Controller — White", price: 7200, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S2, status: "sold", isFeatured: false, views: 198,
    images: ["/images/seed/product-controller.jpg"], ageMonths: 2,
    description:
      "Genuine Sony DualSense controller for PlayStation 5 and PC. Sticks are tight with no drift, adaptive triggers and haptics work flawlessly, and the shell is clean white. Includes original box and USB-C cable. Upgraded to an edge controller so this one needs a new home.",
  },
  {
    key: "treadmill", title: "Folding Home Treadmill — 2.5 HP Motor", price: 36000, category: "sports-outdoors",
    condition: "used", location: "Chattogram", seller: S1, status: "sold", isFeatured: false, views: 167,
    images: ["/images/seed/product-treadmill.jpg"], ageMonths: 1,
    description:
      "Space-saving motorised treadmill with 2.5 HP motor, 12 preset programmes and a 120kg user capacity. Belt runs smoothly and is folded easily for storage under a bed. LCD display shows speed, time, distance and calories. Only selling because we are moving abroad.",
  },
  {
    key: "speaker", title: "Bose SoundLink Flex Bluetooth Speaker", price: 15500, category: "electronics",
    condition: "like-new", location: "Dhaka", seller: S2, status: "sold", isFeatured: false, views: 143,
    images: ["/images/seed/product-speaker.jpg"], ageMonths: 3,
    description:
      "Waterproof, dustproof portable speaker with surprisingly deep bass and crystal-clear vocals. Up to 12 hours of playtime and handles poolside or beach trips with ease. Bought eight months ago and always kept in its case. Includes USB-C charging cable.",
  },
  {
    key: "balancebike", title: "Kids Balance Bike — Adjustable Seat, 2–5 Years", price: 5200, category: "baby-kids",
    condition: "used", location: "Khulna", seller: S1, status: "sold", isFeatured: false, views: 84,
    images: ["/images/seed/product-balancebike.jpg"], ageMonths: 2,
    description:
      "Lightweight balance bike that helps toddlers learn balance before pedalling. Puncture-proof EVA tyres, adjustable seat and handlebar, and a gentle rear brake. Suitable for ages 2–5. Minor scuffs on the frame from normal use; tyres are in good shape.",
  },
  {
    key: "mixer", title: "KitchenAid Artisan 4.8L Stand Mixer — Red", price: 32000, category: "home-living",
    condition: "like-new", location: "Dhaka", seller: S2, status: "sold", isFeatured: false, views: 112,
    images: ["/images/seed/product-mixer.jpg"], ageMonths: 2,
    description:
      "Iconic KitchenAid tilt-head stand mixer in Candy Apple Red with a 4.8-litre stainless steel bowl. Includes dough hook, flat beater and wire whip. Used for weekend baking only and cleaned meticulously after every use. Runs quietly and looks stunning on any counter.",
  },
  {
    key: "fitbit", title: "Fitbit Charge 5 Fitness Tracker", price: 10500, category: "electronics",
    condition: "used", location: "Sylhet", seller: S1, status: "sold", isFeatured: false, views: 96,
    images: ["/images/seed/product-fitbit.jpg"], ageMonths: 3,
    description:
      "Slim fitness tracker with built-in GPS, heart-rate monitoring, sleep tracking and 7-day battery life. Screen is scratch-free and the silicon strap is clean with normal wear. Includes magnetic charging cable. Upgraded to a smartwatch, so this reliable tracker is looking for a new wrist.",
  },
  {
    key: "instantpot", title: "Instant Pot Duo 6L Electric Pressure Cooker", price: 11500, category: "home-living",
    condition: "used", location: "Dhaka", seller: S2, status: "sold", isFeatured: false, views: 77,
    images: ["/images/seed/product-instantpot.jpg"], ageMonths: 2,
    description:
      "6-litre 7-in-1 electric pressure cooker that also works as a slow cooker, rice cooker, steamer and yoghurt maker. Inner pot is clean without scratches and sealing ring was replaced recently. Includes original power cord and trivet. Order was later refunded by admin.",
  },
  {
    key: "clock", title: "Minimalist Silent Wall Clock — 12 Inch", price: 1800, category: "home-living",
    condition: "new", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 33,
    images: ["/images/seed/product-clock.jpg"], ageMonths: 0,
    description:
      "Scandinavian-style silent wall clock with a matte black frame and clean white dial. Sweep movement means no ticking sound in bedrooms or study rooms. Brand new in box, uses one AA battery (not included). Diameter 30cm, lightweight and easy to hang.",
  },
  {
    key: "chair", title: "Ergonomic Mesh Office Chair with Lumbar Support", price: 15800, category: "home-living",
    condition: "used", location: "Dhaka", seller: S2, status: "approved", isFeatured: false, views: 126,
    images: ["/images/seed/product-chair.jpg"], ageMonths: 3,
    description:
      "Breathable mesh office chair with adjustable lumbar support, flip-up armrests, synchro-tilt lock and smooth nylon casters. Gas lift holds height perfectly. Ideal for long work-from-home days. Cleaned and in very good condition with minor wear on one armrest pad.",
  },
  {
    key: "mic", title: "RGB Bluetooth Karaoke Microphone — Brand New", price: 2800, category: "electronics",
    condition: "new", location: "Dhaka", seller: S1, status: "approved", isFeatured: false, views: 29,
    images: ["/images/seed/product-mic.jpg"], ageMonths: 0,
    description:
      "Wireless karaoke microphone with built-in speaker, RGB party lights and echo control. Connects over Bluetooth or AUX and also works as a voice changer for family fun. Brand new in sealed retail box with charging cable and user manual.",
  },
];

// Give each seeded listing a varied creation month across the last six months.
const LISTING_AGE_OVERRIDES = {
  macbook: 1, iphone: 3, headphones: 2, tv: 4, camera: 3, hornet: 4, fzs: 5, bicycle: 2, teaset: 3,
  desk: 1, sofa: 5, saree: 1, jacket: 3, shoes: 2, dress: 2, tennis: 3, dumbbell: 4, books: 1,
  ielts: 2, guitar: 2, keyboard: 4, stroller: 2, toys: 1, wallet: 0, xbox: 0, dining: 0, oneplus: 0,
  sunglasses: 0, dell: 5, redmi: 5, enfield: 4, drawer: 3, controller: 2, treadmill: 1, speaker: 0,
  balancebike: 0, mixer: 0, fitbit: 0, instantpot: 2, clock: 0, chair: 3, mic: 0,
};

/**
 * Order scenarios. `stage` drives the timeline and payment records.
 * status: delivered | shipped | confirmed | refunded | cancelled | pending
 */
const ORDERS = [
  { listing: "dell", buyer: "buyer1", monthsAgo: 5, day: 8, stage: "delivered", method: "sslcommerz", rating: 5, comment: "Laptop arrived exactly as described and was packed very carefully. Tanvir bhai even followed up after delivery to make sure everything was running smoothly. Highly recommended seller!" },
  { listing: "redmi", buyer: "buyer2", monthsAgo: 5, day: 19, stage: "delivered", method: "mock", rating: 4, comment: "Phone is in really good condition and battery health matches the listing. Delivery took one extra day, but Farzana apu kept me updated throughout." },
  { listing: "enfield", buyer: "buyer1", monthsAgo: 4, day: 11, stage: "delivered", method: "sslcommerz", rating: 5, comment: "The bike was even cleaner in person. All papers were ready and the transfer process was completely hassle-free. A trustworthy seller." },
  { listing: "drawer", buyer: "buyer2", monthsAgo: 3, day: 14, stage: "delivered", method: "mock", rating: 4, comment: "Drawers are sturdy and look great next to my desk. There were a couple of tiny scuffs as mentioned in the listing, but overall great value for the price." },
  { listing: "controller", buyer: "buyer1", monthsAgo: 2, day: 9, stage: "delivered", method: "sslcommerz", rating: 5, comment: "Genuine controller with zero stick drift. Came with the box and cable just like the photos. Smooth experience from checkout to delivery." },
  { listing: "treadmill", buyer: "buyer2", monthsAgo: 1, day: 16, stage: "delivered", method: "sslcommerz", rating: 4, comment: "Treadmill works well and folds up nicely. Delivery took some coordination because of the size, but the seller was patient and helpful." },
  { listing: "speaker", buyer: "buyer1", daysAgo: 3, stage: "shipped", method: "sslcommerz" },
  { listing: "balancebike", buyer: "buyer2", daysAgo: 5, stage: "shipped", method: "mock" },
  { listing: "mixer", buyer: "buyer1", daysAgo: 4, stage: "confirmed", method: "sslcommerz" },
  { listing: "fitbit", buyer: "buyer2", daysAgo: 1, stage: "confirmed", method: "mock" },
  { listing: "instantpot", buyer: "buyer1", monthsAgo: 2, day: 6, stage: "refunded", method: "sslcommerz" },
  { listing: "chair", buyer: "buyer1", daysAgo: 7, stage: "cancelled", method: null },
  { listing: "mic", buyer: "buyer2", daysAgo: 4, stage: "cancelled", method: null },
  { listing: "clock", buyer: "buyer1", daysAgo: 1, stage: "pending", method: null },
];

/* --------------------------------- Seeding steps --------------------------------- */
async function ensureUser(spec) {
  let user = await User.findOne({ email: spec.email });
  if (!user) {
    const created = await auth.api.signUpEmail({
      body: { email: spec.email, password: spec.password, name: spec.name },
    });
    user = await User.findById(created.user.id);
  }
  if (!user) throw new Error(`Could not create seed user ${spec.email}`);
  user.set({
    name: spec.name,
    email: spec.email,
    emailVerified: true,
    profileImage: spec.profileImage,
    phone: spec.phone,
    address: spec.address,
    role: spec.role,
    sellerStatus: spec.sellerStatus ?? null,
    businessName: spec.businessName || "",
    businessDescription: spec.businessDescription || "",
    isBanned: false,
  });
  if (!spec.sellerStatus) user.sellerStatus = null;
  await user.save();

  const joined = spec.joinedMonthsAgo === 0 ? daysAgo(2) : monthsAgo(spec.joinedMonthsAgo, 4);
  // Do not move the admin's createdAt far back if the DB already holds real users.
  await backdate(User, user._id, joined, joined);
  return user;
}

async function seedUsers() {
  const map = {};
  for (const spec of USERS) {
    map[spec.key] = await ensureUser(spec);
  }
  return map;
}

async function seedCategories() {
  const map = {};
  for (const [index, spec] of CATEGORIES.entries()) {
    let category = await Category.findOne({ slug: spec.slug });
    if (!category) {
      category = await Category.create({ ...spec, isActive: true });
      const created = monthsAgo(6, 2 + index * 2, 9);
      await backdate(Category, category._id, created, created);
    }
    map[spec.slug] = category;
  }
  return map;
}

async function seedListings(users, categories) {
  const map = {};
  for (const spec of LISTINGS) {
    let listing = await Listing.findOne({ title: spec.title });
    if (!listing) {
      listing = await Listing.create({
        title: spec.title,
        description: spec.description,
        images: spec.images,
        price: spec.price,
        categoryId: categories[spec.category]._id,
        condition: spec.condition,
        location: spec.location,
        sellerId: users[spec.seller]._id,
        status: spec.status,
        isFeatured: Boolean(spec.isFeatured) && spec.status === "approved",
        views: spec.views || 0,
        rejectionReason: spec.rejectionReason || "",
        isDeleted: false,
      });
      const ageMonths = LISTING_AGE_OVERRIDES[spec.key] ?? spec.ageMonths ?? 1;
      const created = ageMonths === 0 ? daysAgo(1 + ((spec.key.charCodeAt(0) % 3) || 1), 15) : monthsAgo(ageMonths, 6 + (spec.key.length % 12), 15);
      await backdate(Listing, listing._id, created, created);
    }
    map[spec.key] = listing;
  }
  return map;
}

function buildHistory(stage, createdAt, buyerId, sellerId) {
  const entries = [
    { status: "pending", at: createdAt, by: buyerId, note: "Checkout started" },
  ];
  if (stage === "cancelled") {
    entries.push({ status: "cancelled", at: addMinutes(createdAt, 25), by: buyerId, note: "Cancelled by buyer before payment" });
    return entries;
  }
  if (stage === "pending") return entries;

  entries.push({ status: "confirmed", at: addMinutes(createdAt, 8), by: null, note: `Payment verified (seed order)` });
  if (stage === "confirmed") return entries;

  if (stage === "refunded") {
    entries.push({ status: "refunded", at: addDays(createdAt, 2), by: null, note: "Refunded by admin — item arrived with a dented lid" });
    return entries;
  }
  entries.push({ status: "shipped", at: addDays(createdAt, 1), by: sellerId, note: "Order shipped by seller" });
  if (stage === "shipped") return entries;

  entries.push({
    status: "delivered",
    at: addDays(createdAt, 3),
    by: stage === "delivered" && entries.length ? buyerId : sellerId,
    note: "Delivery confirmed",
  });
  return entries;
}

async function seedOrders(users, listings) {
  const results = [];
  for (const [index] of ORDERS.entries()) {
    const spec = ORDERS[index];
    const listing = listings[spec.listing];
    if (!listing) continue;
    const listingSpec = LISTINGS.find((item) => item.key === spec.listing);
    const buyer = users[spec.buyer];
    const seller = users[listingSpec.seller];

    const createdAt = spec.daysAgo !== undefined ? daysAgo(spec.daysAgo, 10, 15 + index) : monthsAgo(spec.monthsAgo, spec.day, 13, 10 + index);
    const address = {
      fullName: buyer.name,
      phone: buyer.phone || "+8801700000000",
      address: buyer.address || "Dhaka, Bangladesh",
      city: buyer.address?.includes("Chattogram") ? "Chattogram" : buyer.address?.includes("Sylhet") ? "Sylhet" : "Dhaka",
      postcode: buyer.address?.includes("Chattogram") ? "4225" : "1205",
    };

    const existing = await Order.findOne({ buyerId: buyer._id, listingId: listing._id });
    if (existing) {
      results.push({ order: existing, spec, buyer, seller, listing, createdAt: existing.createdAt });
      continue;
    }

    const paid = !["cancelled", "pending"].includes(spec.stage);
    const isRefunded = spec.stage === "refunded";
    const order = await Order.create({
      buyerId: buyer._id,
      sellerId: seller._id,
      listingId: listing._id,
      amount: listing.price,
      status: spec.stage,
      paymentStatus: paid ? (isRefunded ? "refunded" : "paid") : "unpaid",
      shippingAddress: address,
      listingSnapshot: {
        title: listing.title,
        image: listing.images?.[0] || "",
        price: listing.price,
        condition: listing.condition,
        location: listing.location,
      },
      statusHistory: buildHistory(spec.stage, createdAt, buyer._id, seller._id),
      notes: "",
    });
    await backdate(Order, order._id, createdAt, addMinutes(createdAt, 30));

    if (paid) {
      const method = spec.method === "sslcommerz" ? "sslcommerz" : "mock";
      const paidAt = addMinutes(createdAt, 6);
      const payment = await Payment.create({
        orderId: order._id,
        transactionId: `BCD-SEED${String(index + 1).padStart(3, "0")}-${String(order._id).slice(-6).toUpperCase()}`,
        amount: order.amount,
        method,
        status: isRefunded ? "refunded" : "paid",
        gatewayResponse: {
          status: "VALID",
          verified: true,
          mode: method,
          currency: "BDT",
          amount: order.amount,
          tran_id: `seed-payment-${index + 1}`,
        },
        paidAt,
        refundedAt: isRefunded ? addDays(createdAt, 2) : null,
      });
      await backdate(Payment, payment._id, addMinutes(createdAt, 5), paidAt);
    } else if (spec.stage === "pending" && index === ORDERS.length - 1) {
      // One failed attempt on the pending order makes the transactions screen more realistic.
      const failed = await Payment.create({
        orderId: order._id,
        transactionId: `BCD-SEEDFAIL-${String(order._id).slice(-6).toUpperCase()}`,
        amount: order.amount,
        method: "sslcommerz",
        status: "failed",
        gatewayResponse: { status: "FAILED", verified: false, note: "Card declined at issuer bank (seeded failed attempt)" },
      });
      await backdate(Payment, failed._id, addMinutes(createdAt, 2), addMinutes(createdAt, 2));
    }

    results.push({ order, spec, buyer, seller, listing, createdAt });
  }
  return results;
}

async function seedReviews(orders, users) {
  for (const entry of orders) {
    if (entry.spec.stage !== "delivered" || !entry.spec.rating) continue;
    const existing = await Review.findOne({ orderId: entry.order._id });
    if (existing) continue;
    const reviewedAt = addDays(entry.createdAt, 4);
    const review = await Review.create({
      orderId: entry.order._id,
      reviewerId: entry.buyer._id,
      sellerId: entry.seller._id,
      listingId: entry.listing._id,
      rating: entry.spec.rating,
      comment: entry.spec.comment,
    });
    await backdate(Review, review._id, reviewedAt, reviewedAt);
  }

  // A few extra testimonials from non-seeded buyers would require extra orders (unique orderId),
  // so the delivered seed orders above are the single source of truth for homepage testimonials.
  for (const key of ["seller1", "seller2"]) {
    await recalculateSellerRating(users[key]._id);
  }
}

async function seedApplications(users) {
  const admin = users.admin;
  const specs = [
    {
      user: "seller1",
      businessName: users.seller1.businessName,
      businessDescription: users.seller1.businessDescription,
      status: "approved",
      reviewedAt: monthsAgo(5, 22),
      createdAt: monthsAgo(5, 20),
    },
    {
      user: "seller2",
      businessName: users.seller2.businessName,
      businessDescription: users.seller2.businessDescription,
      status: "approved",
      reviewedAt: monthsAgo(4, 18),
      createdAt: monthsAgo(4, 15),
    },
    {
      user: "applicant",
      businessName: users.applicant.businessName,
      businessDescription: users.applicant.businessDescription,
      status: "pending",
      reviewedAt: null,
      createdAt: daysAgo(1, 16),
    },
    {
      user: "rejected",
      businessName: "Kamal Electronics Hub",
      businessDescription: "Reselling used electronics and accessories from Chattogram with home delivery.",
      status: "rejected",
      reviewedAt: monthsAgo(1, 20),
      createdAt: monthsAgo(2, 10),
      rejectionReason: "The uploaded trade document was expired. Please re-apply with a valid document and a clearer shop photo.",
    },
  ];

  for (const spec of specs) {
    const userId = users[spec.user]._id;
    const existing = await SellerApplication.findOne({ userId });
    const payload = {
      userId,
      businessName: spec.businessName,
      businessDescription: spec.businessDescription,
      nidOrDocument: "/images/seed/document-sample.svg",
      status: spec.status,
      reviewedBy: spec.status === "pending" ? null : admin._id,
      reviewedAt: spec.reviewedAt,
      rejectionReason: spec.rejectionReason || "",
    };
    if (existing) {
      existing.set(payload);
      await existing.save();
    } else {
      const application = await SellerApplication.create(payload);
      await backdate(SellerApplication, application._id, spec.createdAt, spec.reviewedAt || spec.createdAt);
    }
  }
}

async function seedWishlistAndNotifications(users, listings) {
  const wishlists = {
    buyer1: ["macbook", "saree", "guitar", "hornet"],
    buyer2: ["hornet", "desk", "camera", "books"],
  };
  for (const [userKey, keys] of Object.entries(wishlists)) {
    const ids = keys.map((key) => listings[key]?._id).filter(Boolean);
    await User.updateOne({ _id: users[userKey]._id }, { $set: { wishlist: ids } });
  }

  const existing = await Notification.countDocuments();
  if (existing > 0) return;

  const entries = [
    {
      user: "buyer1", type: "order_status", title: "Your order is on the way",
      message: '"Bose SoundLink Flex Bluetooth Speaker" has been shipped. Confirm delivery once you receive it.',
      link: `/dashboard/user/orders`, daysAgo: 1, isRead: false,
    },
    {
      user: "buyer1", type: "review", title: "How was your Treadmill?",
      message: 'Your order for "Folding Home Treadmill — 2.5 HP Motor" was delivered. Share your experience with the seller.',
      link: "/dashboard/user/orders", daysAgo: 3, isRead: false,
    },
    {
      user: "buyer1", type: "payment", title: "Payment successful",
      message: 'Your payment for "KitchenAid Artisan 4.8L Stand Mixer — Red" was verified. Your order is confirmed.',
      link: "/dashboard/user/orders", daysAgo: 4, isRead: true,
    },
    {
      user: "seller1", type: "order", title: "New paid order received",
      message: '"Folding Home Treadmill — 2.5 HP Motor" was purchased for ৳36,000. Please prepare it for shipment.',
      link: "/dashboard/seller/sales", daysAgo: 1, isRead: false,
    },
    {
      user: "seller1", type: "listing", title: "Listing approved",
      message: '"MacBook Air M2 13" (8GB / 256GB SSD)" is now live on the Bechedaw marketplace.',
      link: "/dashboard/seller/listings", daysAgo: 2, isRead: false,
    },
    {
      user: "seller1", type: "listing", title: "New listing awaiting approval",
      message: 'You submitted "OnePlus 11 5G 16GB / 256GB — Eternal Green" for review.',
      link: "/dashboard/seller/listings", daysAgo: 1, isRead: true,
    },
    {
      user: "seller2", type: "review", title: "New 5-star review",
      message: 'Nusrat Jahan left a 5-star review for "PS5 DualSense Wireless Controller — White".',
      link: "/dashboard/seller/profile", daysAgo: 2, isRead: false,
    },
    {
      user: "seller2", type: "listing", title: "Your listing is featured",
      message: '"Handloom Jamdani Saree — Navy Blue" was chosen as a featured listing on the Bechedaw homepage.',
      link: "/dashboard/seller/listings", daysAgo: 1, isRead: false,
    },
    {
      user: "seller2", type: "order", title: "New paid order received",
      message: '"Bose SoundLink Flex Bluetooth Speaker" was purchased for ৳15,500. Please prepare it for shipment.',
      link: "/dashboard/seller/sales", daysAgo: 3, isRead: true,
    },
    {
      user: "applicant", type: "seller_application", title: "Seller application submitted",
      message: 'Your application for "Sadia Handmade Studio" is pending admin review. We will notify you as soon as it is reviewed.',
      link: "/dashboard/user/become-seller", daysAgo: 1, isRead: false,
    },
    {
      user: "admin", type: "seller_application", title: "New seller application",
      message: "Sadia Islam (applicant@bechedaw.com) applied to become a seller as \"Sadia Handmade Studio\".",
      link: "/dashboard/admin/sellers", daysAgo: 1, isRead: false,
    },
    {
      user: "admin", type: "listing", title: "New listing awaiting approval",
      message: 'Tanvir Ahmed submitted "Xbox Series S 512GB with One Controller" for review.',
      link: "/dashboard/admin/listings", daysAgo: 1, isRead: false,
    },
    {
      user: "admin", type: "listing", title: "New listing awaiting approval",
      message: 'Farzana Rahman submitted "6-Seater Solid Wood Dining Table Set" for review.',
      link: "/dashboard/admin/listings", daysAgo: 1, isRead: false,
    },
  ];

  for (const entry of entries) {
    const createdAt = entry.daysAgo ? daysAgo(entry.daysAgo, 9, 30) : new Date();
    const doc = await Notification.create({
      userId: users[entry.user]._id,
      type: entry.type,
      title: entry.title,
      message: entry.message,
      link: entry.link,
      isRead: entry.isRead,
    });
    await backdate(Notification, doc._id, createdAt, createdAt);
  }
}

/**
 * Seed the Bechedaw database.
 * - `onlyIfEmpty` (used by the zero-config dev server) skips when users already exist.
 * - Running without it is safe: users/categories are upserted and listings/orders are only
 *   inserted when they are not already present.
 */
export async function seedDatabase({ onlyIfEmpty = false } = {}) {
  const [userCount, listingCount] = await Promise.all([User.countDocuments(), Listing.countDocuments()]);
  if (onlyIfEmpty && (userCount > 0 || listingCount > 0)) {
    return { seeded: false, reason: "Database already contains data." };
  }

  const users = await seedUsers();
  const categories = await seedCategories();

  let listings = {};
  let orders = [];
  const hasListings = await Listing.countDocuments();
  if (!hasListings) {
    listings = await seedListings(users, categories);
    orders = await seedOrders(users, listings);
    await seedReviews(orders, users);
    await seedWishlistAndNotifications(users, listings);
  }
  await seedApplications(users);

  return {
    seeded: !hasListings,
    counts: {
      users: await User.countDocuments(),
      categories: await Category.countDocuments(),
      listings: await Listing.countDocuments(),
      orders: await Order.countDocuments(),
      payments: await Payment.countDocuments(),
      reviews: await Review.countDocuments(),
      sellerApplications: await SellerApplication.countDocuments(),
      notifications: await Notification.countDocuments(),
    },
  };
}
