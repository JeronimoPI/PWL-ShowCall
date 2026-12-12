def F(key, label, type="text", **kw):
    return {"key": key, "label": label, "type": type, "options": kw.get("options", []), "unit": kw.get("unit", ""),
            "default": kw.get("default", ""), "required": kw.get("required", False), "visible": kw.get("visible", True)}


FIELD_TEMPLATES = {
    "light": [F("fade", "Fade", "number", unit="s", default="3"), F("delay", "Delay", "number", unit="s"),
              F("trigger", "Trigger", "choice", options=["GO op woord", "Visueel", "Timecode", "Follow"]),
              F("preset", "Preset / Sequence"), F("followon", "Follow-on", "checkbox")],
    "video": [F("clip", "Clip / Layer"), F("timecode", "Timecode", "timecode"), F("output", "Output / Screen"), F("fade", "Fade", "number", unit="s")],
    "audio": [F("file", "Cue file"), F("level", "Level", "number", unit="dB"), F("fade", "Fade", "number", unit="s"),
              F("bus", "Bus / Output")],
    "motion": [F("axis", "Axis / Winch"), F("position", "Target position", "number", unit="mm"), F("speed", "Speed", "number", unit="mm/s"),
               F("operator", "Operator", "user")],
    "deco": [F("element", "Deco element"), F("crew", "Crew", "user"), F("note", "Change note")],
    "curtain": [F("action", "Action", "choice", options=["In", "Uit", "Half", "Flash"]), F("speed", "Speed", "choice", options=["Snel", "Normaal", "Traag"])],
    "sfx": [F("effect", "Effect"), F("duration", "Duration", "number", unit="s"), F("safety", "Safety check done", "checkbox"),
            F("operator", "Operator", "user")],
    "followspot": [F("spot", "Spot #", "choice", options=["FS1", "FS2", "FS3", "FS4"]), F("target", "Target / Pick-up"),
                   F("size", "Size", "choice", options=["Full", "Body", "Head"]), F("colour", "Colour frame")],
    "sm": [F("call", "Call text"), F("standby", "Standby given", "checkbox")],
}

STARTER_CATEGORIES = [
    ("Deco", "DEC", "#A3A3A3", "Box", "deco"),
    ("Video", "VID", "#06B6D4", "Tv", "video"),
    ("Lighting", "LX", "#EAB308", "Zap", "light"),
    ("SFX", "SFX", "#F97316", "Flame", "sfx"),
    ("Curtain", "CUR", "#E11D48", "PanelTop", "curtain"),
    ("Motion", "MOT", "#A855F7", "Move", "motion"),
    ("Audio", "SND", "#10B981", "Volume2", "audio"),
    ("Followspot", "FS", "#F5F5F4", "Crosshair", "followspot"),
    ("Stage management", "SM", "#EC4899", "Megaphone", "sm"),
]
