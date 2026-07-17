import json
import io
import requests
from bs4 import BeautifulSoup
from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from openai import OpenAI
from pypdf import PdfReader

app = FastAPI()

# Enable CORS so your React Native Web frontend can talk to this backend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Connect to your local LM Studio server
ai_client = OpenAI(
    base_url="http://localhost:1234/v1",
    api_key="lm-studio"
)


def _parse_model_json_response(raw_content):
    """Extract a JSON object from LM Studio output, even when it is wrapped in markdown or prose."""
    if raw_content is None:
        raise HTTPException(status_code=502, detail="LM Studio returned an empty response. Make sure a model is loaded and running at localhost:1234.")

    if isinstance(raw_content, list):
        parts = []
        for part in raw_content:
            if isinstance(part, dict):
                text = part.get("text") or part.get("content")
                if isinstance(text, str):
                    parts.append(text)
            elif isinstance(part, str):
                parts.append(part)
        raw_content = "".join(parts)

    if not isinstance(raw_content, str):
        raw_content = str(raw_content)

    cleaned = raw_content.strip()
    if not cleaned:
        raise HTTPException(status_code=502, detail="LM Studio returned an empty response. Make sure a model is loaded and running at localhost:1234.")

    if cleaned.startswith("```json"):
        cleaned = cleaned[7:].strip()
    elif cleaned.startswith("```"):
        cleaned = cleaned[3:].strip()

    if cleaned.endswith("```"):
        cleaned = cleaned[:-3].strip()

    try:
        return json.loads(cleaned, strict=False)
    except json.JSONDecodeError as exc:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            candidate = cleaned[start:end + 1]
            repaired = []
            in_string = False
            escaped = False

            for char in candidate:
                if escaped:
                    repaired.append(char)
                    escaped = False
                    continue

                if char == "\\":
                    repaired.append(char)
                    escaped = True
                    continue

                if char == '"':
                    in_string = not in_string
                    repaired.append(char)
                    continue

                if in_string and char in "\n\r":
                    repaired.append("\\n")
                    continue

                if in_string and char == "\t":
                    repaired.append("\\t")
                    continue

                if char in "\x00\x01\x02\x03\x04\x05\x06\x07\x08\x0b\x0c\x0e\x0f\x10\x11\x12\x13\x14\x15\x16\x17\x18\x19\x1a\x1b\x1c\x1d\x1e\x1f":
                    continue

                repaired.append(char)

            try:
                return json.loads("".join(repaired), strict=False)
            except json.JSONDecodeError as parse_exc:
                raise HTTPException(status_code=502, detail=f"LM Studio returned invalid JSON: {parse_exc}") from parse_exc
        raise HTTPException(status_code=502, detail=f"LM Studio returned invalid JSON: {exc}") from exc


def extract_text_from_pdf(file_bytes: bytes) -> str:
    """Reads raw PDF bytes and extracts plain text from all pages."""
    try:
        pdf_stream = io.BytesIO(file_bytes)
        reader = PdfReader(pdf_stream)
        text = ""
        for page in reader.pages:
            extracted = page.extract_text()
            if extracted:
                text += extracted + "\n"
        return text.strip()
    except Exception:
        raise HTTPException(status_code=400, detail="Failed to read PDF. Ensure it is a valid text-based file.")

def scrape_job_url(url: str) -> str:
    """Scrapes the job description text from a web URL."""
    try:
        headers = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}
        response = requests.get(url, headers=headers, timeout=10)
        response.raise_for_status()
        
        soup = BeautifulSoup(response.text, "html.parser")
        
        # Remove script and style elements that pollute the text
        for script in soup(["script", "style", "nav", "footer", "header"]):
            script.extract()
            
        text = soup.get_text(separator=" ")
        # Clean up excessive whitespace
        lines = (line.strip() for line in text.splitlines())
        clean_text = " ".join(chunk for chunk in lines if chunk)
        
        return clean_text[:4000] # Limit to 4000 chars to keep inference fast
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not scrape job URL: {str(e)}")

@app.post("/api/analyze-and-tailor")
async def analyze_and_tailor(
    job_url: str = Form(...),
    resume_file: UploadFile = File(...)
):
    """
    1. Scrapes the job posting URL.
    2. Extracts text from the uploaded PDF resume.
    3. Uses local LM Studio to calculate a match score AND rewrite the resume!
    """
    if not job_url.strip():
        raise HTTPException(status_code=400, detail="Job URL cannot be empty.")
        
    if not resume_file.filename.endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Please upload a .pdf file.")

    # Step A: Extract Data
    file_bytes = await resume_file.read()
    resume_text = extract_text_from_pdf(file_bytes)
    job_text = scrape_job_url(job_url)

    # Step B: Command Local LLM
    system_prompt = """
    You are an AI Applicant Tracking System (ATS) and expert executive resume writer.
    Compare the candidate's resume against the scraped job description.
    
    You MUST respond ONLY with a valid JSON object matching this exact schema:
    {
      "match_score": 75,
      "analysis": "A 2-sentence summary explaining why they match or what skills they lack.",
      "updated_resume": "The fully rewritten, tailored, ATS-optimized resume in clean plain text/markdown. You must incorporate missing keywords from the job description into their real experience organically.",
      "cover_letter": "A compelling, professional cover letter tailored to the target job description based on the candidate's background in plain text/markdown."
    }
    """

    user_prompt = f"""
    === TARGET JOB DESCRIPTION (Scraped from URL) ===
    {job_text}

    === CANDIDATE ORIGINAL RESUME ===
    {resume_text[:4000]}
    """

    try:
        response = ai_client.chat.completions.create(
            model="local-model",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt}
            ],
            temperature=0.2, # Low temperature for analytical accuracy
            max_tokens=4000,  # High token limit so it can write the full new resume
            timeout=120
        )

        raw_content = response.choices[0].message.content
        ai_result = _parse_model_json_response(raw_content)
        return {"status": "success", "result": ai_result}

    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"LM Studio processing failed: {str(e)}")