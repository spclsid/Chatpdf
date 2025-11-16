import OpenAI from "openai";

// Access your API key as an environment variable
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function getEmbeddings(text: string) {
  try {
    // Replace newlines with spaces for best results
    const inputText = text.replace(/\n/g, " ");
    const response = await openai.embeddings.create({
      model: "text-embedding-3-small", // or "text-embedding-3-large"
      input: inputText,
      encoding_format: "float", // ensures you'll get a float[] as values
    });
    // The embedding vector (array of floats) is found in:
    const embedding = response.data[0].embedding;
    // console.log(embedding);
    return embedding; // This matches your required return type
  } catch (error) {
    console.log("error calling openai embeddings api", error);
    throw error;
  }
}
