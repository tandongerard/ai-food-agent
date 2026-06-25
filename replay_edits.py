import json
import os

log_file = "/Users/tandonhawes/.gemini/antigravity/brain/222751d1-d903-4d21-a540-0d8ec2867e91/.system_generated/logs/transcript_full.jsonl"
app_file = "/Users/tandonhawes/Documents/Work/ai-food-agent/frontend/src/App.tsx"

os.system(f"git checkout -- {app_file}")
with open(app_file, "r") as f:
    content = f.read()

for line in open(log_file):
    try:
        step = json.loads(line)
        if step.get("step_index", 0) > 5000: # Stop before my edits
            break
        
        if "tool_calls" in step:
            for call in step["tool_calls"]:
                if call["name"] == "replace_file_content" and "App.tsx" in call["args"].get("TargetFile", ""):
                    tc = call["args"].get("TargetContent", "")
                    rc = call["args"].get("ReplacementContent", "")
                    content = content.replace(tc, rc)
                elif call["name"] == "multi_replace_file_content" and "App.tsx" in call["args"].get("TargetFile", ""):
                    for chunk in call["args"].get("ReplacementChunks", []):
                        tc = chunk.get("TargetContent", "")
                        rc = chunk.get("ReplacementContent", "")
                        content = content.replace(tc, rc)
    except Exception as e:
        print("Error:", e)

with open(app_file, "w") as f:
    f.write(content)
print("Replay completed!")
