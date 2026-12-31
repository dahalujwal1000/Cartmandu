"""The products added on 2026-12-31 for the Women, Men and Kids sections (step K1).

generate_catalog.py builds them after everything in CATALOG. They stay in a list of their own,
because every product draws from the same random numbers: one more in the middle would change the
prices, sellers and stock of all that come after it.
"""

# category -> subcategory -> (title, brand, price in NPR, type)
ADDED = {
    "Kids' Fashion": {
        "Girls' Clothes": [
            ("Girls' Blue Floral Sleeveless Dress", "Generic", 1299, "dress"),
            ("Girls' Strawberry Print Dress", "Generic", 1199, "dress"),
            ("Girls' Party Dress with Ruffled Cape", "Generic", 1799, "dress"),
            ("Girls' Pink Polka Dot Dress", "Generic", 1399, "dress"),
            ("Girls' Green Summer Playsuit", "Generic", 999, "dress"),
            ("Girls' Lace Sleeveless Frock", "Generic", 1599, "dress"),
            ("Girls' White Top and Red Shorts Set", "Generic", 1149, "dress"),
            ("Girls' White Embroidered Collar Dress", "Generic", 1499, "dress"),
            ("Girls' Flamingo Print Top", "Generic", 699, "tshirt"),
            ("Girls' Knitted Yoke Cardigan", "Generic", 1899, "sweater"),
        ],
        "Boys' Clothes": [
            ("Boys' Striped Turtle T-Shirt", "Generic", 649, "tshirt"),
            ("Boys' Tropical Print Bomber Jacket", "Generic", 1999, "jacket"),
            ("Boys' Grey Sweatshirt and Joggers Set", "Generic", 1699, "trousers"),
            ("Boys' Striped Hooded Coat", "Generic", 2199, "jacket"),
            ("Boys' Little Horse Graphic T-Shirt", "Generic", 599, "tshirt"),
            ("Boys' Patterned Knit Sweater Vest", "Generic", 1299, "sweater"),
            ("Boys' Reindeer Winter Sweater", "Generic", 1499, "sweater"),
            ("Boys' Mustard Fleece Joggers", "Generic", 899, "trousers"),
            ("Boys' Printed Short Sleeve Shirt", "Generic", 899, "shirt"),
            ("Boys' Plain T-Shirt Pack of 3", "Generic", 1199, "tshirt"),
        ],
        "Baby Clothes": [
            ("Baby White Short Sleeve Bodysuit", "Generic", 499, "babywear"),
            ("Baby Plain White T-Shirt", "Generic", 399, "babywear"),
            ("Baby Chunky Knit Sweater", "Generic", 1199, "babywear"),
            ("Baby Raglan Knit Sweater", "Generic", 1099, "babywear"),
            ("Baby Socks Pack of 5", "Generic", 449, "socks"),
            ("Baby Ruffle Top and Bloomers Set", "Generic", 1099, "babywear"),
            ("Baby Animal Print Romper", "Generic", 699, "babywear"),
            ("Baby Long Sleeve Cotton Romper", "Generic", 799, "babywear"),
            ("Baby Nordic Pattern Knit Cardigan", "Generic", 1499, "babywear"),
            ("Baby Flower Patch Sweatshirt", "Generic", 999, "babywear"),
        ],
        "Footwear": [
            ("Baby Turquoise Soft Sole Shoes", "Generic", 799, "shoes"),
            ("Kids' Red Canvas High Tops", "Generic", 1199, "shoes"),
            ("Kids' Blue Denim Sneakers", "Generic", 1299, "shoes"),
            ("Baby Star Print Shoes", "Generic", 749, "shoes"),
            ("Baby Knitted Booties", "Generic", 499, "shoes"),
            ("Kids' Cross Strap Leather Look Sandals", "Generic", 1099, "sandal"),
            ("Kids' Brown Two Strap Sandals", "Generic", 899, "sandal"),
            ("Girls' Bow Mary Jane Shoes", "Generic", 1299, "shoes"),
            ("Kids' Yellow Rain Boots", "Generic", 1099, "boot"),
            ("Baby Fleece Lined Winter Boots", "Generic", 1199, "boot"),
        ],
    },
    "Women's Fashion": {
        "Ethnic Wear": [
            ("Yellow Embroidered Tiered Kurti", "Generic", 2299, "kurta"),
            ("Navy Paisley Print Kurti", "Generic", 1999, "kurta"),
            ("Red Floral Straight Cut Kurti", "Generic", 1899, "kurta"),
            ("Maroon V-Neck Festive Kurta", "Generic", 3299, "kurta"),
            ("Red Embroidered Bridal Lehenga", "Generic", 14999, "lehenga"),
        ],
        "Western Wear": [
            ("Palm Print Wide Leg Trousers", "Generic", 1699, "trousers"),
            ("Women's Belted Mom Fit Jeans", "Generic", 2199, "jeans"),
            ("Women's Green Cable Knit Sweater", "Generic", 2299, "sweater"),
            ("Women's White Turtleneck Sweater", "Generic", 1999, "sweater"),
            ("Women's Sleeveless Black Shift Dress", "Generic", 1899, "dress"),
            ("Pink Floral Three-Quarter Sleeve Dress", "Generic", 2599, "dress"),
            ("Women's Herringbone Long Coat", "Generic", 4999, "jacket"),
        ],
    },
    "Men's Fashion": {
        "Clothing": [
            ("Colour Block Zip Polo Shirt", "Generic", 1499, "tshirt"),
            ("Classic Cotton Polo T-Shirt", "Generic", 1199, "tshirt"),
            ("Pullover Fleece Hoodie", "Generic", 1999, "sweater"),
            ("Navy Slim Fit Blazer", "Generic", 5999, "jacket"),
            ("Checked Formal Blazer", "Generic", 6499, "jacket"),
            ("Beige Drawstring Chinos", "Generic", 1899, "trousers"),
            ("Dark Blue Straight Fit Jeans", "Generic", 2499, "jeans"),
            ("Cotton Lounge Shorts", "Generic", 899, "trousers"),
            ("Denim Jacket with Corduroy Collar", "Generic", 3499, "jacket"),
        ],
        "Accessories": [
            ("Tan Leather Look Belt", "Generic", 899, "belt"),
            ("Black Bifold Wallet", "Generic", 999, "wallet"),
            ("Grey Knitted Winter Socks", "Generic", 399, "socks"),
        ],
    },
}
