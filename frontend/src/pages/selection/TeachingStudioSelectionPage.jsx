import React, { useCallback, useEffect, useState } from "react";
import {
  getGithubRepositories,
  getLeetCodeProfile,
  getProfileSnapshot,
  getResumes,
  getTeachingProgress,
} from "../../services/careerService";
import TeachingStudioSelectionView from "../../components/TeachingStudioSelectionView";

export default function TeachingStudioSelectionPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hubLeetcode, setHubLeetcode] = useState(null);
  const [hubRepos, setHubRepos] = useState([]);
  const [hubResumes, setHubResumes] = useState([]);
  const [hubSnapshotData, setHubSnapshotData] = useState(null);
  const [hubProgressData, setHubProgressData] = useState(null);

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [lcRes, repoRes, snapRes, resumeRes, progRes] = await Promise.allSettled([
        getLeetCodeProfile(),
        getGithubRepositories({ limit: 1000, offset: 0 }),
        getProfileSnapshot(),
        getResumes(),
        getTeachingProgress(),
      ]);

      const allFailed = [lcRes, repoRes, snapRes, resumeRes, progRes].every(
        (r) => r.status === "rejected"
      );
      if (allFailed) {
        setError("Unable to load your connected learning profile data.");
      }

      if (lcRes.status === "fulfilled" && lcRes.value) setHubLeetcode(lcRes.value);
      if (repoRes.status === "fulfilled" && repoRes.value) {
        const list = Array.isArray(repoRes.value)
          ? repoRes.value
          : repoRes.value?.repositories || [];
        setHubRepos(list);
      }
      if (snapRes.status === "fulfilled" && snapRes.value) setHubSnapshotData(snapRes.value);
      if (resumeRes.status === "fulfilled" && resumeRes.value) {
        const list = Array.isArray(resumeRes.value)
          ? resumeRes.value
          : resumeRes.value?.resumes || [];
        setHubResumes(list);
      }
      if (progRes.status === "fulfilled" && progRes.value) setHubProgressData(progRes.value);
    } catch {
      setError("Unable to load your connected learning profile data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTelemetry();
  }, [loadTelemetry]);

  return (
    <TeachingStudioSelectionView
      loading={loading}
      error={error}
      onRetry={loadTelemetry}
      hubLeetcode={hubLeetcode}
      hubRepos={hubRepos}
      hubResumes={hubResumes}
      hubSnapshotData={hubSnapshotData}
      hubProgressData={hubProgressData}
    />
  );
}
