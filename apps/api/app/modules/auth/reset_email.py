"""The email with the link for a new password. English and Nepali: an account has no language."""

SUBJECT = "Reset your Cartmandu password"


def reset_email(link: str, minutes: int) -> str:
    nepali_minutes = str(minutes).translate(str.maketrans("0123456789", "०१२३४५६७८९"))
    return (
        "Someone asked to reset the password for this Cartmandu account.\n\n"
        f"Choose a new password here (the link works once, for {minutes} minutes):\n{link}\n\n"
        "If it was not you, ignore this email: your password stays the same.\n\n"
        "----\n\n"
        "कसैले यो Cartmandu खाताको पासवर्ड रिसेट गर्न खोज्नुभयो।\n\n"
        f"यहाँ नयाँ पासवर्ड छान्नुहोस् (लिङ्क एक पटक मात्र, {nepali_minutes} मिनेटसम्म चल्छ):\n"
        f"{link}\n\n"
        "तपाईंले होइन भने यो इमेल बेवास्ता गर्नुहोस्: तपाईंको पासवर्ड उही रहन्छ।\n"
    )
