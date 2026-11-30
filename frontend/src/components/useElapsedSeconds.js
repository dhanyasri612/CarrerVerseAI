import { useEffect, useState } from "react";

export default function useElapsedSeconds(active) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!active) {
      setSeconds(0);
      return undefined;
    }

    const startedAt = Date.now();
    const updateElapsed = () => setSeconds(Math.floor((Date.now() - startedAt) / 1000));
    updateElapsed();
    const intervalId = window.setInterval(updateElapsed, 1000);
    return () => window.clearInterval(intervalId);
  }, [active]);

  return seconds;
}
