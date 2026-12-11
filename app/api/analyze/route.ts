import { GoogleGenerativeAI } from "@google/generative-ai";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { text } = await req.json();
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "API 키가 설정되지 않았습니다." }, { status: 500 });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });

    const prompt = `
당신은 친절하고 전문적인 영어회화 튜터입니다.
사용자가 학원에서 적은 두서없는 영어 필기나 문장, 단어를 입력하면 학습하기 좋은 JSON 배열 형태로 분석해 주세요.

[분석 규칙]
1. 입력 텍스트에서 핵심 회화 표현(expression), 필수 단어/숙어(vocabulary), 교정할 문법/실수 포인트(grammar)를 추출하세요.
2. 단순 단어 하나만 입력된 경우에도 회화에서 바로 쓸 수 있는 자연스러운 원어민 예문을 만들어주세요.
3. 반드시 아래 JSON 배열 형식만 출력하세요 (마크다운 백틱 없이 순수 JSON만 반환).

[
  {
    "category": "expression" | "vocabulary" | "grammar",
    "english": "핵심 영어 문장 또는 단어",
    "korean": "자연스러운 한국어 뜻",
    "study_point": "뉘앙스 차이, 문법 포인트, 한국인이 자주 틀리는 점 등 핵심 설명 (2~3줄 이내)",
    "example_en": "실생활 응용 영어 예문",
    "example_ko": "응용 예문 한국어 해석"
  }
]

[사용자 입력 텍스트]
${text}
`;

    const result = await model.generateContent(prompt);
    const responseText = result.response.text().replace(/```json|```/g, "").trim();
    const items = JSON.parse(responseText);

    return NextResponse.json({ items });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || "분석 중 오류가 발생했습니다." }, { status: 500 });
  }
}
