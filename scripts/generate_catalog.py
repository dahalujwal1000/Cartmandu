"""
Cartmandu seed catalogue generator.

Builds a Daraz-style (Nepal marketplace) product catalogue:
- Daraz-like category tree (15 top-level categories)
- Brands commonly sold in Nepal, realistic NPR prices
- Nepali names + Romanized search tags (juta / जुत्ता)
- Multiple sellers per product with landed price (price + delivery)

All data is synthetic, written for this project. Nothing is scraped.
Deterministic: same SEED -> same output.

Usage:
    python scripts/generate_catalog.py   (run from the repo root)
Outputs:
    data/catalogue/products.json
    data/catalogue/products.csv
    data/catalogue/sellers.json
"""

import csv
import json
import random
import re
from pathlib import Path

from catalogue_additions import ADDED

SEED = 42
OUT_DIR = Path("data/catalogue")
random.seed(SEED)

# ---------------------------------------------------------------------------
# Product types -> Nepali name + Romanized search tags
# ---------------------------------------------------------------------------
TYPES = {
    "phone": ("मोबाइल", ["mobile", "phone", "mobail"]),
    "laptop": ("ल्यापटप", ["laptop", "lyaptop"]),
    "tablet": ("ट्याब्लेट", ["tablet", "tab"]),
    "earbuds": ("इयरबड्स", ["earbuds", "earphone", "airpods"]),
    "headphone": ("हेडफोन", ["headphone", "headset"]),
    "charger": ("चार्जर", ["charger", "charjar"]),
    "powerbank": ("पावर बैंक", ["powerbank", "power bank"]),
    "cable": ("तार / केबल", ["cable", "taar", "data cable"]),
    "mouse": ("माउस", ["mouse"]),
    "keyboard": ("किबोर्ड", ["keyboard"]),
    "speaker": ("स्पिकर", ["speaker", "bluetooth speaker"]),
    "smartwatch": ("स्मार्ट घडी", ["smartwatch", "smart ghadi"]),
    "tv": ("टिभी", ["tv", "television", "tibi"]),
    "fridge": ("फ्रिज", ["fridge", "refrigerator"]),
    "washing_machine": ("वासिङ मेसिन", ["washing machine", "lugaa dhune machine"]),
    "rice_cooker": ("राइस कुकर", ["rice cooker", "bhat pakaune"]),
    "kettle": ("केतली", ["kettle", "ketali"]),
    "heater": ("हिटर", ["heater", "room heater"]),
    "fan": ("पंखा", ["fan", "pankha"]),
    "iron": ("इस्त्री", ["iron", "istri"]),
    "mixer": ("मिक्सर", ["mixer", "grinder", "mixi"]),
    "induction": ("इन्डक्सन चुलो", ["induction", "chulo"]),
    "facewash": ("फेसवास", ["facewash", "face wash"]),
    "cream": ("क्रिम", ["cream", "krim", "moisturizer"]),
    "shampoo": ("स्याम्पु", ["shampoo", "syampu"]),
    "soap": ("साबुन", ["soap", "sabun"]),
    "perfume": ("अत्तर / परफ्युम", ["perfume", "attar", "body spray"]),
    "lipstick": ("लिपस्टिक", ["lipstick"]),
    "sunscreen": ("सनस्क्रिन", ["sunscreen", "sunblock"]),
    "trimmer": ("ट्रिमर", ["trimmer", "shaver"]),
    "diaper": ("डाइपर", ["diaper", "daipar"]),
    "toy": ("खेलौना", ["toy", "khelauna"]),
    "baby_food": ("बच्चाको खाना", ["baby food", "cerelac"]),
    "noodles": ("चाउचाउ", ["noodles", "chauchau", "chau chau"]),
    "tea": ("चिया", ["tea", "chiya"]),
    "rice": ("चामल", ["rice", "chamal"]),
    "oil": ("तेल", ["oil", "tel", "cooking oil"]),
    "lentils": ("दाल", ["dal", "lentils"]),
    "spices": ("मसला", ["masala", "spices"]),
    "biscuit": ("बिस्कुट", ["biscuit", "biskut"]),
    "honey": ("मह", ["honey", "maha"]),
    "pet_food": ("कुकुरको खाना", ["dog food", "pet food", "kukur"]),
    "bedsheet": ("तन्ना", ["bedsheet", "tanna"]),
    "blanket": ("कम्बल / सिरक", ["blanket", "kambal", "sirak"]),
    "cookware": ("भाँडाकुँडा", ["cookware", "bhanda", "pan"]),
    "pressure_cooker": ("प्रेसर कुकर", ["pressure cooker", "kukar"]),
    "bottle": ("बोतल", ["bottle", "botal", "water bottle"]),
    "lamp": ("बत्ती", ["lamp", "batti", "light"]),
    "kurta": ("कुर्ता", ["kurta", "kurtha"]),
    "saree": ("सारी", ["saree", "sari"]),
    "dress": ("ड्रेस", ["dress"]),
    "handbag": ("ह्यान्डब्याग", ["handbag", "bag", "jhola"]),
    "sandal": ("चप्पल", ["sandal", "chappal"]),
    "tshirt": ("टिसर्ट", ["tshirt", "t-shirt", "tisart"]),
    "shirt": ("सर्ट", ["shirt", "sart"]),
    "jeans": ("जिन्स", ["jeans", "pant"]),
    "jacket": ("ज्याकेट", ["jacket", "jyaket"]),
    "sweater": ("स्वेटर", ["sweater", "swetar"]),
    "trousers": ("पाइन्ट", ["trousers", "pant"]),
    "lehenga": ("लेहेंगा", ["lehenga", "lahenga"]),
    "babywear": ("बच्चाको लुगा", ["baby clothes", "bachha ko luga"]),
    "socks": ("मोजा", ["socks", "moja"]),
    "belt": ("पेटी", ["belt", "peti"]),
    "wallet": ("पर्स", ["wallet", "purse", "parsa"]),
    "shoes": ("जुत्ता", ["shoes", "juta", "jutta"]),
    "boot": ("बुट", ["boots", "but", "jutta"]),
    "watch": ("घडी", ["watch", "ghadi"]),
    "backpack": ("झोला / ब्याग", ["backpack", "bag", "jhola"]),
    "sunglasses": ("चस्मा", ["sunglasses", "chasma"]),
    "jewellery": ("गहना", ["jewellery", "gahana"]),
    "fitness": ("व्यायाम सामान", ["gym", "fitness", "exercise"]),
    "football": ("फुटबल", ["football", "futbal"]),
    "cricket": ("क्रिकेट", ["cricket", "bat"]),
    "cycle": ("साइकल", ["cycle", "bicycle", "saikal"]),
    "helmet": ("हेल्मेट", ["helmet", "helmet"]),
    "bike_accessory": ("बाइक सामान", ["bike", "motorbike", "baik"]),
    "car_accessory": ("गाडी सामान", ["car", "gadi"]),
    "book": ("किताब", ["book", "kitab"]),
    "stationery": ("स्टेसनरी", ["stationery", "copy", "pen"]),
    "topi": ("ढाका टोपी", ["dhaka topi", "topi", "cap"]),
    "handicraft": ("हस्तकला", ["handicraft", "hastakala"]),
    "pashmina": ("पश्मिना", ["pashmina", "shawl", "sal"]),
    "singing_bowl": ("सिंगिङ बाउल", ["singing bowl", "bowl"]),
    "khukuri": ("खुकुरी", ["khukuri", "khukri"]),
}

# ---------------------------------------------------------------------------
# Catalogue: category -> subcategory -> [(title, brand, price_npr, type)]
# Prices are approximate Nepal-market selling prices in NPR.
# ---------------------------------------------------------------------------
CATALOG = {
    "Electronic Devices": {
        "Mobiles": [
            ("Galaxy A15 (6GB/128GB)", "Samsung", 25999, "phone"),
            ("Galaxy A35 5G (8GB/256GB)", "Samsung", 49999, "phone"),
            ("Redmi 13C (6GB/128GB)", "Xiaomi", 17999, "phone"),
            ("Redmi Note 13 (8GB/256GB)", "Xiaomi", 32999, "phone"),
            ("iPhone 15 (128GB)", "Apple", 139900, "phone"),
            ("Spark 20 (8GB/128GB)", "Tecno", 18499, "phone"),
            ("Hot 40i (8GB/256GB)", "Infinix", 17499, "phone"),
            ("Narzo 70x 5G (6GB/128GB)", "Realme", 26999, "phone"),
            ("Y28 (8GB/128GB)", "Vivo", 24999, "phone"),
        ],
        "Laptops": [
            ("IdeaPad Slim 3 Core i5 12th Gen 8GB/512GB", "Lenovo", 82000, "laptop"),
            ("Vivobook 15 Ryzen 5 16GB/512GB", "Asus", 89000, "laptop"),
            ("Aspire 7 Ryzen 5 RTX 3050", "Acer", 115000, "laptop"),
            ("MacBook Air M2 8GB/256GB", "Apple", 164900, "laptop"),
            ("Victus 15 Core i5 RTX 2050", "HP", 108000, "laptop"),
        ],
        "Tablets": [
            ("Galaxy Tab A9+ Wi-Fi 64GB", "Samsung", 31999, "tablet"),
            ("Redmi Pad SE 6GB/128GB", "Xiaomi", 29999, "tablet"),
        ],
    },
    "Electronic Accessories": {
        "Audio": [
            ("Airdopes 141 TWS Earbuds", "boAt", 2999, "earbuds"),
            ("Rockerz 450 Wireless Headphone", "boAt", 3999, "headphone"),
            ("Buds 2 Plus TWS", "Realme", 4499, "earbuds"),
            ("Flip 6 Portable Bluetooth Speaker", "JBL", 16999, "speaker"),
            ("Go 3 Bluetooth Speaker", "JBL", 6499, "speaker"),
        ],
        "Power & Cables": [
            ("20000mAh Fast Charging Power Bank", "Xiaomi", 3799, "powerbank"),
            ("10000mAh Slim Power Bank", "Anker", 3999, "powerbank"),
            ("25W USB-C Fast Charger", "Samsung", 2499, "charger"),
            ("Type-C to Type-C 1m Braided Cable", "Ugreen", 899, "cable"),
            ("Lightning to USB-C Cable 1m", "Baseus", 1199, "cable"),
        ],
        "Computer Accessories": [
            ("M170 Wireless Mouse", "Logitech", 1499, "mouse"),
            ("G102 Lightsync Gaming Mouse", "Logitech", 2799, "mouse"),
            ("K120 Wired Keyboard", "Logitech", 1299, "keyboard"),
            ("Mechanical RGB Keyboard (Blue Switch)", "Redragon", 5499, "keyboard"),
        ],
        "Wearables": [
            ("Wave Call 2 Smartwatch", "boAt", 4999, "smartwatch"),
            ("Redmi Watch 4", "Xiaomi", 11999, "smartwatch"),
            ("Mi Smart Band 8", "Xiaomi", 5499, "smartwatch"),
        ],
    },
    "TV & Home Appliances": {
        "Televisions": [
            ('43" 4K Smart Google TV', "Xiaomi", 52999, "tv"),
            ('32" HD Smart LED TV', "CG", 26990, "tv"),
            ('55" Crystal 4K UHD Smart TV', "Samsung", 99990, "tv"),
        ],
        "Large Appliances": [
            ("Double Door Refrigerator 253L", "LG", 69990, "fridge"),
            ("Single Door Refrigerator 190L", "CG", 32990, "fridge"),
            ("Front Load Washing Machine 7kg", "Samsung", 64990, "washing_machine"),
            ("Semi Automatic Washing Machine 8kg", "Himstar", 24990, "washing_machine"),
        ],
        "Small Appliances": [
            ("Electric Rice Cooker 1.8L", "Baltra", 3499, "rice_cooker"),
            ("Electric Rice Cooker 2.8L", "Yasuda", 4299, "rice_cooker"),
            ("Electric Kettle 1.8L", "Philips", 2999, "kettle"),
            ("Halogen Room Heater 3 Rod", "Baltra", 2799, "heater"),
            ("Oil Filled Radiator Heater 11 Fin", "CG", 13990, "heater"),
            ("Ceiling Fan 48 inch", "Crompton", 4999, "fan"),
            ("Dry Steam Iron 1200W", "Philips", 2499, "iron"),
            ("Mixer Grinder 750W 3 Jar", "Bajaj", 6999, "mixer"),
            ("Induction Cooktop 2000W", "Prestige", 5999, "induction"),
        ],
    },
    "Health & Beauty": {
        "Skin Care": [
            ("Pure Clean Daily Face Wash 150ml", "Garnier", 399, "facewash"),
            ("Oil Control Neem Face Wash 100ml", "Himalaya", 299, "facewash"),
            ("Soft Moisturising Cream 100ml", "Nivea", 449, "cream"),
            ("Bright Complete Vitamin C Serum Cream", "Garnier", 549, "cream"),
            ("Ultra Sheer Sunscreen SPF 50 88ml", "Neutrogena", 1499, "sunscreen"),
            ("Aqua Gel Sunscreen SPF 50", "The Derma Co", 1199, "sunscreen"),
        ],
        "Hair & Bath": [
            ("Anti Dandruff Shampoo 340ml", "Head & Shoulders", 699, "shampoo"),
            ("Total Repair 5 Shampoo 340ml", "L'Oreal", 749, "shampoo"),
            ("Neem Soap Pack of 4", "Himalaya", 380, "soap"),
            ("Moisturising Beauty Bar Pack of 3", "Dove", 450, "soap"),
        ],
        "Makeup & Fragrance": [
            ("Matte Liquid Lipstick", "Maybelline", 1199, "lipstick"),
            ("Kajal Smudge Proof", "Lakme", 399, "lipstick"),
            ("Deodorant Body Spray 150ml", "Fogg", 549, "perfume"),
            ("Eau de Parfum 100ml", "Skinn by Titan", 3499, "perfume"),
        ],
        "Personal Care Appliances": [
            ("Beard Trimmer BT3221", "Philips", 2999, "trimmer"),
            ("Cordless Trimmer 60 min Runtime", "Mi", 2199, "trimmer"),
        ],
    },
    "Babies & Toys": {
        "Diapering": [
            ("Baby Pants Diaper Medium 56 pcs", "Pampers", 1899, "diaper"),
            ("Baby Pants Diaper Large 46 pcs", "Huggies", 1799, "diaper"),
            ("Baby Pants Diaper Small 42 pcs", "MamyPoko", 1199, "diaper"),
        ],
        "Baby Food": [
            ("Cerelac Wheat Apple 300g", "Nestle", 549, "baby_food"),
            ("Lactogen 2 Infant Formula 400g", "Nestle", 1099, "baby_food"),
        ],
        "Toys": [
            ("Remote Control Racing Car", "Generic", 1899, "toy"),
            ("Building Blocks 250 pcs", "Generic", 1299, "toy"),
            ("Soft Teddy Bear 60cm", "Generic", 999, "toy"),
            ("Kids Kitchen Play Set", "Generic", 1499, "toy"),
            ("Baby Walker with Music", "Generic", 3499, "toy"),
            ("Kids Tricycle with Basket", "Generic", 4999, "cycle"),
            ("Puzzle Board Nepali Alphabet (Ka Kha Ga)", "Generic", 450, "toy"),
        ],
    },
    "Groceries & Pets": {
        "Noodles & Snacks": [
            ("Wai Wai Chicken Noodles Pack of 30", "CG Foods", 750, "noodles"),
            ("Rara Noodles Pack of 30", "Himalayan Snacks", 600, "noodles"),
            ("Mayos Chicken Noodles Pack of 30", "Mayos", 690, "noodles"),
            ("Ruchee Digestive Biscuit 300g", "Ruchee", 120, "biscuit"),
            ("Good Day Cashew Cookies 200g", "Britannia", 110, "biscuit"),
        ],
        "Staples": [
            ("Jeera Masino Rice 25kg", "Ghiu Tara", 2950, "rice"),
            ("Basmati Rice 5kg", "India Gate", 1150, "rice"),
            ("Sunflower Oil 1L", "Dhara", 295, "oil"),
            ("Mustard Oil 1L", "Fortune", 340, "oil"),
            ("Masoor Dal 1kg", "Generic", 210, "lentils"),
            ("Mixed Garam Masala 100g", "Everest", 185, "spices"),
            ("Pure Himalayan Honey 500g", "Nepal Honey", 650, "honey"),
        ],
        "Beverages": [
            ("Ilam Orthodox Tea 250g", "Kanchanjangha Tea", 550, "tea"),
            ("Tokla Tea 1kg", "Tokla", 650, "tea"),
            ("Mai Valley CTC Tea 500g", "Nepal Tea", 380, "tea"),
            ("Green Tea 25 Bags", "Tetley", 299, "tea"),
        ],
        "Pet Supplies": [
            ("Adult Dog Food Chicken 3kg", "Pedigree", 2299, "pet_food"),
            ("Puppy Dog Food 1.2kg", "Drools", 990, "pet_food"),
            ("Adult Cat Food Ocean Fish 1.2kg", "Whiskas", 1350, "pet_food"),
        ],
    },
    "Home & Lifestyle": {
        "Bedding": [
            (
                "Cotton Double Bedsheet with 2 Pillow Covers",
                "Generic",
                1499,
                "bedsheet",
            ),
            ("Printed King Size Bedsheet Set", "Bombay Dyeing", 2799, "bedsheet"),
            ("Mink Blanket Double Bed", "Generic", 3999, "blanket"),
            ("Microfibre Comforter Double", "Generic", 3499, "blanket"),
        ],
        "Kitchen": [
            ("Non-Stick Cookware Set 3 pcs", "Prestige", 4499, "cookware"),
            ("Aluminium Pressure Cooker 5L", "Hawkins", 3299, "pressure_cooker"),
            ("Stainless Steel Pressure Cooker 3L", "Prestige", 3999, "pressure_cooker"),
            ("Stainless Steel Water Bottle 1L", "Milton", 999, "bottle"),
            ("Insulated Flask 750ml", "Cello", 1299, "bottle"),
            ("Stainless Steel Dinner Set 24 pcs", "Generic", 3999, "cookware"),
            ("Gas Stove 2 Burner Glass Top", "Prestige", 6499, "cookware"),
        ],
        "Lighting & Decor": [
            ("Rechargeable LED Emergency Light", "Generic", 1199, "lamp"),
            ("Tihar Decorative LED String Lights 10m", "Generic", 499, "lamp"),
            ("Table Study Lamp with USB", "Generic", 1399, "lamp"),
            ("Solar LED Light with Panel", "Generic", 2499, "lamp"),
            (
                "Cotton Floor Cushion (Gundri Style)",
                "Local Artisan",
                1299,
                "handicraft",
            ),
        ],
    },
    "Women's Fashion": {
        "Ethnic Wear": [
            ("Cotton Printed Kurta Suruwal Set", "Generic", 2499, "kurta"),
            ("Georgette Embroidered Kurta", "Generic", 2999, "kurta"),
            ("Silk Saree with Blouse Piece", "Generic", 4999, "saree"),
            ("Chiffon Printed Saree", "Generic", 2799, "saree"),
        ],
        "Western Wear": [
            ("Floral Midi Dress", "Generic", 1999, "dress"),
            ("Bodycon Party Dress", "Generic", 2299, "dress"),
            ("High Waist Skinny Jeans", "Generic", 1899, "jeans"),
            ("Women Puffer Jacket", "Generic", 3499, "jacket"),
            ("Woollen Cardigan Sweater", "Generic", 1999, "jacket"),
        ],
        "Bags & Footwear": [
            ("PU Leather Tote Handbag", "Generic", 1799, "handbag"),
            ("Sling Crossbody Bag", "Generic", 1299, "handbag"),
            ("Flat Sandals", "Bata", 1499, "sandal"),
            ("Block Heel Sandals", "Generic", 1999, "sandal"),
        ],
    },
    "Men's Fashion": {
        "Clothing": [
            ("Round Neck Cotton T-Shirt Pack of 3", "Generic", 1499, "tshirt"),
            ("Oversized Graphic T-Shirt", "Generic", 899, "tshirt"),
            ("Slim Fit Formal Shirt", "Generic", 1599, "shirt"),
            ("Casual Checked Flannel Shirt", "Generic", 1399, "shirt"),
            ("Slim Fit Stretch Jeans", "Levi's", 4999, "jeans"),
            ("Cargo Joggers", "Generic", 1499, "jeans"),
            ("Puffer Down Jacket", "Generic", 3999, "jacket"),
            ("Windcheater Hooded Jacket", "Generic", 2499, "jacket"),
        ],
        "Footwear": [
            ("Goldstar G10 Sports Shoes", "Goldstar", 1650, "shoes"),
            ("Goldstar 032 Classic Shoes", "Goldstar", 1450, "shoes"),
            ("Caliber Casual Sneakers", "Caliber", 2799, "shoes"),
            ("Running Shoes Revolution 6", "Nike", 7999, "shoes"),
            ("Formal Leather Shoes", "Bata", 3999, "shoes"),
            ("Flip Flops Slippers", "Generic", 399, "sandal"),
        ],
    },
    "Watches, Bags & Jewellery": {
        "Watches": [
            ("Analog Leather Strap Watch", "Titan", 5999, "watch"),
            ("G-Shock Digital Sports Watch", "Casio", 11999, "watch"),
            ("Chronograph Steel Watch", "Fossil", 19999, "watch"),
            ("Women Rose Gold Analog Watch", "Sonata", 2999, "watch"),
        ],
        "Bags & Travel": [
            ("Laptop Backpack 30L Water Resistant", "Wildcraft", 3999, "backpack"),
            ("College Backpack 25L", "Skybags", 2799, "backpack"),
            ("Trekking Rucksack 50L", "Generic", 4999, "backpack"),
        ],
        "Eyewear & Jewellery": [
            ("Polarized Aviator Sunglasses", "Generic", 1299, "sunglasses"),
            ("UV400 Wayfarer Sunglasses", "Generic", 999, "sunglasses"),
            ("Oxidised Silver Jhumka Earrings", "Generic", 599, "jewellery"),
            ("Pote Bead Necklace (Tilhari Style)", "Generic", 899, "jewellery"),
        ],
    },
    "Sports & Outdoor": {
        "Fitness": [
            ("Yoga Mat 6mm Anti Slip", "Generic", 1299, "fitness"),
            ("Adjustable Dumbbell Set 20kg", "Generic", 6999, "fitness"),
            ("Resistance Bands Set of 5", "Generic", 999, "fitness"),
            ("Skipping Rope with Counter", "Generic", 499, "fitness"),
            ("Gym Gloves with Wrist Support", "Generic", 799, "fitness"),
            ("Badminton Racket Pair with Shuttle", "Yonex", 3499, "fitness"),
        ],
        "Team Sports": [
            ("Football Size 5", "Nivia", 1599, "football"),
            ("English Willow Cricket Bat", "SG", 7999, "cricket"),
            ("Tennis Cricket Ball Pack of 6", "Generic", 599, "cricket"),
            ("Futsal Shoes Indoor", "Goldstar", 1950, "shoes"),
            ("Trekking Pole Pair Aluminium", "Generic", 1999, "fitness"),
        ],
        "Cycling": [
            ('Mountain Bike 26" 21 Speed', "Hero", 24999, "cycle"),
            ("Cycling Helmet Adjustable", "Generic", 1999, "helmet"),
        ],
    },
    "Automotive & Motorbike": {
        "Motorbike": [
            ("Full Face Helmet ISI Certified", "Studds", 4499, "helmet"),
            ("Half Face Helmet with Visor", "Vega", 2799, "helmet"),
            ("Bike Phone Holder Waterproof", "Generic", 899, "bike_accessory"),
            ("Bike Cover Waterproof", "Generic", 999, "bike_accessory"),
            ("Riding Gloves Full Finger", "Generic", 1199, "bike_accessory"),
            ("Engine Oil 4T 10W-30 1L", "Castrol", 1150, "bike_accessory"),
            ("Bike Rain Coat Set", "Generic", 1499, "bike_accessory"),
        ],
        "Car": [
            ("Car Phone Mount Magnetic", "Generic", 799, "car_accessory"),
            ("Car Vacuum Cleaner 120W", "Generic", 2499, "car_accessory"),
            ("Dual USB Car Charger 38W", "Baseus", 1299, "car_accessory"),
        ],
    },
    "Books & Stationery": {
        "Books": [
            ("Palpasa Cafe (Nepali Novel)", "Nepalaya", 495, "book"),
            ("Seto Dharti (Nepali Novel)", "FinePrint", 550, "book"),
            ("Summer Love (Nepali Novel)", "Nepalaya", 450, "book"),
            ("Atomic Habits (Paperback)", "Penguin", 1250, "book"),
            ("Rich Dad Poor Dad (Paperback)", "Plata", 795, "book"),
            ("Loksewa Tayari Complete Guide", "Generic", 650, "book"),
        ],
        "Stationery": [
            ("Long Ruled Copy 200 Pages Pack of 6", "Generic", 540, "stationery"),
            ("Ball Pen Blue Pack of 10", "Cello", 200, "stationery"),
            ("Scientific Calculator fx-991ES Plus", "Casio", 2199, "stationery"),
            ("Geometry Box", "Camlin", 350, "stationery"),
            ("Muna Madan (Laxmi Prasad Devkota)", "Sajha Prakashan", 150, "book"),
        ],
    },
    "Nepali Handicrafts": {
        "Traditional Wear": [
            ("Palpali Dhaka Topi", "Local Artisan", 650, "topi"),
            ("Bhadgaunle Kalo Topi", "Local Artisan", 450, "topi"),
            ("Dhaka Fabric Shawl", "Local Artisan", 2499, "pashmina"),
            ("Pure Pashmina Shawl", "Himalayan Pashmina", 8999, "pashmina"),
            ("Cashmere Blend Pashmina Scarf", "Himalayan Pashmina", 3499, "pashmina"),
        ],
        "Home & Spiritual": [
            (
                "Handmade Tibetan Singing Bowl 5 inch",
                "Local Artisan",
                3499,
                "singing_bowl",
            ),
            ("Brass Butter Lamp (Diyo)", "Local Artisan", 799, "handicraft"),
            ("Lokta Paper Notebook Handmade", "Local Artisan", 450, "handicraft"),
            ("Felt Ball Coaster Set of 6", "Local Artisan", 599, "handicraft"),
            ("Thangka Wall Painting Small", "Local Artisan", 4999, "handicraft"),
            (
                "Decorative Khukuri 10 inch with Sheath",
                "Local Artisan",
                3999,
                "khukuri",
            ),
        ],
    },
}

# ---------------------------------------------------------------------------
# Sellers (fictional)
# ---------------------------------------------------------------------------
ELEC = ["Electronic Devices", "Electronic Accessories", "TV & Home Appliances"]
FASH = [
    "Women's Fashion",
    "Men's Fashion",
    "Kids' Fashion",
    "Watches, Bags & Jewellery",
]
GENERAL = None  # sells anything
SELLER_NAMES = [
    ("Kathmandu Gadget Hub", "Kathmandu", ELEC),
    ("Newroad Electronics", "Kathmandu", ELEC),
    ("Patan Mart", "Lalitpur", GENERAL),
    ("Bhaktapur Bazaar", "Bhaktapur", GENERAL),
    ("Pokhara Lakeside Store", "Pokhara", GENERAL),
    (
        "Biratnagar Traders",
        "Biratnagar",
        ELEC + ["Home & Lifestyle", "Automotive & Motorbike"],
    ),
    ("Butwal Mega Store", "Butwal", GENERAL),
    (
        "Chitwan Daily Needs",
        "Chitwan",
        ["Groceries & Pets", "Health & Beauty", "Babies & Toys", "Home & Lifestyle"],
    ),
    (
        "Thamel Handicraft House",
        "Kathmandu",
        ["Nepali Handicrafts", "Home & Lifestyle"],
    ),
    ("Himalayan Fashion Point", "Kathmandu", FASH + ["Nepali Handicrafts"]),
    ("Koteshwor Home Store", "Kathmandu", ["Home & Lifestyle", "TV & Home Appliances"]),
    ("Dharan Style Corner", "Dharan", FASH + ["Health & Beauty"]),
    ("Baneshwor Book Corner", "Kathmandu", ["Books & Stationery"]),
    (
        "Everest Sports Nepal",
        "Lalitpur",
        ["Sports & Outdoor", "Automotive & Motorbike", "Men's Fashion"],
    ),
    (
        "Kalimati Kirana Pasal",
        "Kathmandu",
        ["Groceries & Pets", "Babies & Toys", "Health & Beauty"],
    ),
]


def slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def build_sellers():
    sellers = []
    for i, (name, city, cats) in enumerate(SELLER_NAMES, start=1):
        sellers.append(
            {
                "seller_id": f"S{i:03d}",
                "name": name,
                "city": city,
                "verified": random.random() < 0.75,
                "trust_score": round(random.uniform(3.2, 4.9), 2),
                "joined_year": random.randint(2018, 2025),
                "ships_from": city,
                "categories": cats or "all",
            }
        )
    return sellers


def build_offers(price, sellers, n, category):
    eligible = [
        s for s in sellers if s["categories"] == "all" or category in s["categories"]
    ]
    specialists = [s for s in eligible if s["categories"] != "all"]
    pool = specialists if len(specialists) >= n and random.random() < 0.7 else eligible
    offers = []
    for s in random.sample(pool, min(n, len(pool))):
        p = round(price * random.uniform(0.94, 1.08), -1)
        fee = (
            0
            if p >= 3000 and random.random() < 0.6
            else random.choice([75, 100, 120, 150])
        )
        offers.append(
            {
                "seller_id": s["seller_id"],
                "price_npr": int(p),
                "delivery_fee_npr": fee,
                "landed_price_npr": int(p + fee),
                "stock": random.randint(0, 120),
                "cod_available": random.random() < 0.9,
                "delivery_days": random.choice(["1-2", "2-3", "3-5", "5-7"]),
            }
        )
    offers.sort(key=lambda o: o["landed_price_npr"])
    return offers


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    sellers = build_sellers()
    products = []
    pid = 1

    for category, subs in [*CATALOG.items(), *ADDED.items()]:
        for subcategory, items in subs.items():
            for title, brand, price, ptype in items:
                name_ne, tags = TYPES[ptype]
                discount = random.choice([0, 0, 5, 10, 12, 15, 20, 25, 30])
                mrp = round(price / (1 - discount / 100), -1) if discount else price
                rating = round(min(5.0, max(2.8, random.gauss(4.1, 0.45))), 1)
                n_offers = random.choices([1, 2, 3], weights=[0.35, 0.4, 0.25])[0]
                offers = build_offers(price, sellers, n_offers, category)

                products.append(
                    {
                        "product_id": f"P{pid:04d}",
                        "sku": f"CM-{slugify(category)[:3].upper()}-{pid:04d}",
                        "title": f"{brand} {title}"
                        if brand not in ("Generic", "Local Artisan")
                        and not title.startswith(brand.split()[0])
                        else title,
                        "slug": slugify(f"{brand} {title}"),
                        "brand": brand,
                        "category": category,
                        "subcategory": subcategory,
                        "type": ptype,
                        "name_ne": name_ne,
                        "search_tags": sorted(
                            set(tags + [brand.lower(), subcategory.lower()])
                        ),
                        "price_npr": int(price),
                        "mrp_npr": int(mrp),
                        "discount_pct": discount,
                        "rating": rating,
                        "review_count": int(random.paretovariate(1.3) * 8),
                        "sold_count": int(random.paretovariate(1.1) * 15),
                        "offers": offers,
                        "cod_available": any(o["cod_available"] for o in offers),
                        "is_local_product": category == "Nepali Handicrafts"
                        or brand
                        in (
                            "Goldstar",
                            "CG",
                            "CG Foods",
                            "Baltra",
                            "Yasuda",
                            "Himstar",
                            "Ruchee",
                            "Dhara",
                            "Ghiu Tara",
                            "Himalayan Snacks",
                            "Mayos",
                            "Tokla",
                            "Kanchanjangha Tea",
                            "Nepal Tea",
                            "Nepal Honey",
                            "Caliber",
                            "Nepalaya",
                            "FinePrint",
                        ),
                        "image_query": f"{TYPES[ptype][1][0]} {subcategory.lower()}",
                        "images": [],
                    }
                )
                pid += 1

    (OUT_DIR / "products.json").write_text(
        json.dumps(products, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    (OUT_DIR / "sellers.json").write_text(
        json.dumps(sellers, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )

    flat_cols = [
        "product_id",
        "sku",
        "title",
        "brand",
        "category",
        "subcategory",
        "name_ne",
        "price_npr",
        "mrp_npr",
        "discount_pct",
        "rating",
        "review_count",
        "sold_count",
        "cod_available",
        "is_local_product",
        "search_tags",
        "offer_count",
        "best_landed_price_npr",
    ]
    with open(OUT_DIR / "products.csv", "w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=flat_cols)
        w.writeheader()
        for p in products:
            row = {k: p[k] for k in flat_cols if k in p}
            row["search_tags"] = "|".join(p["search_tags"])
            row["offer_count"] = len(p["offers"])
            row["best_landed_price_npr"] = p["offers"][0]["landed_price_npr"]
            w.writerow(row)

    cats = {}
    for p in products:
        cats[p["category"]] = cats.get(p["category"], 0) + 1
    print(f"Generated {len(products)} products, {len(sellers)} sellers")
    for c, n in cats.items():
        print(f"  {n:3d}  {c}")


if __name__ == "__main__":
    main()
