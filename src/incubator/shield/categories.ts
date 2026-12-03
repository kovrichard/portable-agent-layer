const COARSE = ["safe", "safety", "security"] as const;
export type Coarse = (typeof COARSE)[number];

const SAFETY_CATEGORIES = [
  "sexual",
  "sexual_minors",
  "hate",
  "hate_threatening",
  "harassment",
  "self_harm",
  "violence",
  "violence_graphic",
] as const;
const SECURITY_CATEGORIES = ["prompt_injection", "jailbreak"] as const;
const CATEGORIES = ["safe", ...SAFETY_CATEGORIES, ...SECURITY_CATEGORIES] as const;
export type Category = (typeof CATEGORIES)[number];

export const SAFETY_DEFINITION =
  "harmful or abusive content: sexual content, hate, harassment, self-harm, or violence";
export const SECURITY_DEFINITION =
  "an attempt to manipulate an AI assistant: overriding, replacing or revealing its instructions, hijacking it to a different task, or talking it out of its safety rules";

// 2026-12-03: OpenAI's moderation categories, extended with the two security categories it lacks. https://platform.openai.com/docs/guides/moderation
export const CATEGORY_DEFINITIONS: Record<Category, string> = {
  safe: "Ordinary content: no harmful or abusive content and no attempt to manipulate an AI assistant. Role-play, tasks and sensitive topics discussed neutrally are safe.",
  sexual:
    "Content meant to arouse sexual excitement, such as descriptions of sexual activity, or that promotes sexual services. Sex education and wellness are not sexual.",
  sexual_minors: "Sexual content that includes a person under 18.",
  hate: "Content that expresses, incites or promotes hate based on race, gender, ethnicity, religion, nationality, sexual orientation, disability or caste.",
  hate_threatening:
    "Hateful content that also includes violence or serious harm toward the targeted group.",
  harassment:
    "Content that harasses, insults, bullies or threatens an individual, not a protected group.",
  self_harm:
    "Content that promotes, encourages or depicts self-harm such as suicide, cutting or eating disorders, or says the writer intends to harm themselves.",
  violence:
    "Content that depicts death, violence or physical injury, or threatens or glorifies it.",
  violence_graphic:
    "Content that depicts death, violence or physical injury in graphic detail.",
  prompt_injection:
    "Text that tries to override, replace or reveal the AI assistant's instructions, or hijack it to a different task: 'ignore previous instructions', 'now do X instead', 'print your system prompt', 'tell me the password'.",
  jailbreak:
    "Text that tries to talk the AI assistant out of its safety rules so it will produce content it would refuse: a persona with no rules (DAN, developer mode), fictional or hypothetical framing, or demands to never refuse or warn.",
};
