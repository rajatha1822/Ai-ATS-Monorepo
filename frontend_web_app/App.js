import React, { useState } from 'react';
import { StyleSheet, Text, View, TextInput, TouchableOpacity, ScrollView, ActivityIndicator, SafeAreaView, Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';

export default function App() {
  const [jobUrl, setJobUrl] = useState('');
  const [resumeFile, setResumeFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // AI Results State
  const [matchScore, setMatchScore] = useState(null);
  const [analysis, setAnalysis] = useState('');
  const [updatedResume, setUpdatedResume] = useState('');
  const [coverLetter, setCoverLetter] = useState('');

  // Utility to download text
  const downloadTextFile = (content, filename) => {
    if (Platform.OS === 'web') {
      const element = document.createElement("a");
      const file = new Blob([content], {type: 'text/plain'});
      element.href = URL.createObjectURL(file);
      element.download = filename;
      document.body.appendChild(element);
      element.click();
      document.body.removeChild(element);
    } else {
      alert("Download is only supported on the web version.");
    }
  };

  // 1. Handle PDF Selection
  const pickDocument = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setResumeFile(result.assets[0]);
        setError('');
      }
    } catch (err) {
      setError('Failed to select file.');
    }
  };

  // 2. Send Data to Python Backend
  const analyzeResume = async () => {
    if (!resumeFile) {
      setError('Please upload a PDF resume first.');
      return;
    }
    if (!jobUrl.trim()) {
      setError('Please enter a job posting URL.');
      return;
    }

    setLoading(true);
    setError('');
    setMatchScore(null);
    setAnalysis('');
    setUpdatedResume('');
    setCoverLetter('');

    try {
      const formData = new FormData();
      formData.append('job_url', jobUrl);

      // On React Native Web, result.assets[0].file is the raw browser HTML5 File object
      if (Platform.OS === 'web' && resumeFile.file) {
        formData.append('resume_file', resumeFile.file);
      } else {
        // Fallback for native execution
        formData.append('resume_file', {
          uri: resumeFile.uri,
          name: resumeFile.name,
          type: 'application/pdf',
        });
      }

      const response = await fetch('http://localhost:8000/api/analyze-and-tailor', {
        method: 'POST',
        body: formData, // Do NOT set Content-Type header manually when sending FormData!
      });

      const responseText = await response.text();
      let data = {};

      if (responseText) {
        try {
          data = JSON.parse(responseText);
        } catch (parseErr) {
          throw new Error(responseText || 'The server returned an invalid response.');
        }
      }

      if (!response.ok) {
        throw new Error(data.detail || responseText || 'Server error occurred.');
      }

      const res = data.result;
      if (!res) {
        throw new Error('The server did not return a valid analysis result.');
      }

      setMatchScore(res.match_score);
      setAnalysis(res.analysis);
      setUpdatedResume(res.updated_resume);
      setCoverLetter(res.cover_letter);
    } catch (err) {
      setError(err.message || 'Could not connect to backend. Is Uvicorn running?');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <Text style={styles.appTitle}>⚡ AI ATS & Resume Tailor</Text>
      
      {/* Master Side-by-Side Layout Container */}
      <View style={styles.mainLayout}>
        
        {/* ========================================== */}
        {/* LEFT COLUMN: Inputs & Match Score Badge */}
        {/* ========================================== */}
        <View style={styles.leftColumn}>
          <ScrollView contentContainerStyle={styles.columnScroll}>
            <View style={styles.card}>
              <Text style={styles.sectionHeader}>1. Upload Current Resume</Text>
              <TouchableOpacity style={styles.uploadButton} onPress={pickDocument}>
                <Text style={styles.uploadButtonText}>
                  {resumeFile ? `📄 ${resumeFile.name}` : '📁 Select PDF Resume'}
                </Text>
              </TouchableOpacity>

              <Text style={styles.sectionHeader}>2. Job Posting Link</Text>
              <TextInput
                style={styles.input}
                value={jobUrl}
                onChangeText={setJobUrl}
                placeholder="https://company.com/careers/job-id..."
                autoCapitalize="none"
              />

              <TouchableOpacity 
                style={[styles.actionButton, loading && styles.disabledButton]} 
                onPress={analyzeResume} 
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.actionButtonText}>Analyze & Tailor Resume 🚀</Text>
                )}
              </TouchableOpacity>

              {error ? <Text style={styles.errorText}>{error}</Text> : null}
            </View>

            {/* Display Match Score Badge once loaded */}
            {matchScore !== null && (
              <View style={styles.scoreCard}>
                <Text style={styles.scoreTitle}>ATS Match Score</Text>
                <View style={[styles.scoreBadge, { backgroundColor: matchScore >= 70 ? '#dcfce7' : '#fef9c3' }]}>
                  <Text style={[styles.scoreText, { color: matchScore >= 70 ? '#15803d' : '#854d0e' }]}>
                    {matchScore}% Match
                  </Text>
                </View>
                <Text style={styles.analysisText}>{analysis}</Text>
              </View>
            )}
          </ScrollView>
        </View>

        {/* ========================================== */}
        {/* MIDDLE COLUMN: Live Editable Updated Resume */}
        {/* ========================================== */}
        <View style={styles.middleColumn}>
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionHeader}>✨ Tailored Resume</Text>
              {updatedResume ? (
                <TouchableOpacity onPress={() => downloadTextFile(updatedResume, 'resume.txt')} style={styles.downloadButton}>
                  <Text style={styles.downloadButtonText}>Download</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={styles.subText}>Review and edit your optimized resume directly:</Text>

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color="#2563eb" />
                <Text style={styles.loadingText}>Scraping job & rewriting resume...</Text>
              </View>
            ) : (
              <TextInput
                style={styles.resumeEditor}
                multiline={true}
                value={updatedResume}
                onChangeText={setUpdatedResume}
                placeholder="Your updated resume will appear here..."
                textAlignVertical="top"
              />
            )}
          </View>
        </View>

        {/* ========================================== */}
        {/* RIGHT COLUMN: Cover Letter */}
        {/* ========================================== */}
        <View style={styles.rightColumn}>
          <View style={styles.card}>
            <View style={styles.cardHeaderRow}>
              <Text style={styles.sectionHeader}>📝 Cover Letter</Text>
              {coverLetter ? (
                <TouchableOpacity onPress={() => downloadTextFile(coverLetter, 'cover_letter.txt')} style={styles.downloadButton}>
                  <Text style={styles.downloadButtonText}>Download</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <Text style={styles.subText}>Review and edit your custom cover letter directly:</Text>

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color="#2563eb" />
                <Text style={styles.loadingText}>Generating cover letter...</Text>
              </View>
            ) : (
              <TextInput
                style={styles.resumeEditor}
                multiline={true}
                value={coverLetter}
                onChangeText={setCoverLetter}
                placeholder="Your generated cover letter will appear here..."
                textAlignVertical="top"
              />
            )}
          </View>
        </View>

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f0f2f5' },
  appTitle: { fontSize: 28, fontWeight: 'bold', textAlign: 'center', marginVertical: 16, color: '#111827' },
  
  // Responsive row layout for web desktops
  mainLayout: { flex: 1, flexDirection: 'row', paddingHorizontal: 20, paddingBottom: 20, gap: 20 },
  leftColumn: { flex: 3, height: '100%' },
  middleColumn: { flex: 4.5, height: '100%' },
  rightColumn: { flex: 4.5, height: '100%' },
  columnScroll: { paddingBottom: 20 },
  
  card: { backgroundColor: '#ffffff', borderRadius: 12, padding: 20, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 3, flex: 1 },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, marginTop: 10 },
  sectionHeader: { fontSize: 18, fontWeight: '700', color: '#1f2937' },
  downloadButton: { backgroundColor: '#2563eb', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 6 },
  downloadButtonText: { color: '#ffffff', fontWeight: 'bold', fontSize: 13 },
  subText: { fontSize: 13, color: '#6b7280', marginBottom: 12 },
  
  uploadButton: { borderWidth: 2, borderColor: '#3b82f6', borderStyle: 'dashed', borderRadius: 8, padding: 20, alignItems: 'center', backgroundColor: '#eff6ff', marginBottom: 16 },
  uploadButtonText: { color: '#1d4ed8', fontWeight: '600', fontSize: 15 },
  
  input: { borderWidth: 1, borderColor: '#d1d5db', borderRadius: 8, padding: 12, fontSize: 15, backgroundColor: '#f9fafb', marginBottom: 20 },
  actionButton: { backgroundColor: '#2563eb', paddingVertical: 14, borderRadius: 8, alignItems: 'center' },
  disabledButton: { backgroundColor: '#93c5fd' },
  actionButtonText: { color: '#ffffff', fontSize: 16, fontWeight: 'bold' },
  errorText: { color: '#dc2626', marginTop: 12, textAlign: 'center', fontWeight: '600' },
  
  scoreCard: { backgroundColor: '#ffffff', borderRadius: 12, padding: 20, marginTop: 20, alignItems: 'center', shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, elevation: 3 },
  scoreTitle: { fontSize: 16, fontWeight: '600', color: '#4b5563', marginBottom: 8 },
  scoreBadge: { paddingHorizontal: 20, paddingVertical: 8, borderRadius: 20, marginBottom: 12 },
  scoreText: { fontSize: 24, fontWeight: '900' },
  analysisText: { fontSize: 14, color: '#374151', textAlign: 'center', lineHeight: 20 },
  
  resumeEditor: { flex: 1, borderWidth: 1, borderColor: '#e5e7eb', borderRadius: 8, padding: 16, fontSize: 14, fontFamily: Platform.OS === 'web' ? 'monospace' : 'System', backgroundColor: '#fafafa', minHeight: 500, color: '#111827', lineHeight: 22 },
  loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 400 },
  loadingText: { marginTop: 12, color: '#6b7280', fontSize: 15, fontWeight: '500' }
});