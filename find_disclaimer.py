import json

log_file = "/Users/tandonhawes/.gemini/antigravity/brain/222751d1-d903-4d21-a540-0d8ec2867e91/.system_generated/logs/transcript_full.jsonl"

disclaimer_step = None

for line in open(log_file):
    try:
        step = json.loads(line)
        if "tool_calls" in step:
            for call in step["tool_calls"]:
                if "Disclaimer" in str(call):
                    disclaimer_step = step.get("step_index")
                    print(f"Found Disclaimer edit at step {disclaimer_step}")
                    break
    except Exception as e:
        pass

print("Last disclaimer step:", disclaimer_step)
