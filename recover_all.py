import json
import os
import glob

brain_dir = "/Users/tandonhawes/.gemini/antigravity/brain"
app_file = "/Users/tandonhawes/Documents/Work/ai-food-agent/frontend/src/App.tsx"

os.system(f"git checkout -- {app_file}")
with open(app_file, "r") as f:
    content = f.read()

transcripts = []
for file in glob.glob(f"{brain_dir}/*/.system_generated/logs/transcript_full.jsonl"):
    transcripts.append(file)

transcripts.sort(key=os.path.getmtime)

for log_file in transcripts:
    for line in open(log_file):
        try:
            step = json.loads(line)
            if log_file.endswith("222751d1-d903-4d21-a540-0d8ec2867e91/.system_generated/logs/transcript_full.jsonl"):
                if step.get("step_index", 0) > 5484: # Stop exactly before disclaimer edit
                    break
            
            if "tool_calls" in step:
                for call in step["tool_calls"]:
                    if call["name"] == "write_to_file" and "App.tsx" in call["args"].get("TargetFile", ""):
                        content = call["args"].get("CodeContent", "")
                    elif call["name"] == "replace_file_content" and "App.tsx" in call["args"].get("TargetFile", ""):
                        tc = call["args"].get("TargetContent", "")
                        rc = call["args"].get("ReplacementContent", "")
                        if call["args"].get("AllowMultiple", False):
                            content = content.replace(tc, rc)
                        else:
                            content = content.replace(tc, rc, 1)
                    elif call["name"] == "multi_replace_file_content" and "App.tsx" in call["args"].get("TargetFile", ""):
                        for chunk in call["args"].get("ReplacementChunks", []):
                            tc = chunk.get("TargetContent", "")
                            rc = chunk.get("ReplacementContent", "")
                            if chunk.get("AllowMultiple", False):
                                content = content.replace(tc, rc)
                            else:
                                content = content.replace(tc, rc, 1)
        except:
            pass

with open(app_file, "w") as f:
    f.write(content)
print("Replay completed!")
