# AI ATS Monorepo

This monorepo contains a local Applicant Tracking System (ATS) and resume tailoring application. It is split into a Python backend and a React Native web frontend.

## Project Structure

- `/backend_server` - A FastAPI backend that handles PDF parsing, web scraping, and communicates with a local LM Studio instance to analyze resumes.
- `/frontend_web_app` - A React Native (Expo) web application for the user interface.

## Prerequisites

- [Node.js](https://nodejs.org/) (for the frontend)
- [Python 3.8+](https://www.python.org/) (for the backend)
- [LM Studio](https://lmstudio.ai/) running a local model on port 1234.

## Running the Backend

1. Navigate to the backend directory:
   ```bash
   cd backend_server
   ```
2. Install dependencies (e.g., `fastapi`, `uvicorn`, `openai`, `pypdf`, `beautifulsoup4`, `requests`).
3. Start the FastAPI server:
   ```bash
   uvicorn main:app --reload
   ```

## Running the Frontend

1. Navigate to the frontend directory:
   ```bash
   cd frontend_web_app
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the Expo development server:
   ```bash
   npm start
   ```

## Usage

Upload a PDF resume and provide a target job URL. The backend will parse your resume, scrape the job posting, and use the local LLM to generate an ATS match score and an optimized, tailored version of your resume.
