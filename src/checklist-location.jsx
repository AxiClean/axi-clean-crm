import React from 'react';
import { MapPin } from 'lucide-react';
import { evidenceTime } from './report-model';

export function readDeviceLocation() {
  return new Promise((resolve) => {
    const geolocation = globalThis.navigator?.geolocation;
    if (!geolocation) { resolve(null); return; }
    const deadline = setTimeout(() => resolve(null), 15000);
    const finish = (location) => { clearTimeout(deadline); resolve(location); };
    try {
      geolocation.getCurrentPosition(({ coords: { latitude, longitude, accuracy } }) => {
        finish([latitude, longitude, accuracy].every(Number.isFinite) ? { latitude, longitude, accuracy } : null);
      }, () => finish(null), { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 });
    } catch { finish(null); }
  });
}

export function ChecklistLocation({ location, showTime }) {
  if (!location) return null;
  const { latitude, longitude, accuracy, capturedAt } = location;
  return <small className="checklist-location"><MapPin size={12} aria-hidden="true" /> <span>Device location: {latitude.toFixed(5)}, {longitude.toFixed(5)} · ±{Math.ceil(accuracy)} m{showTime && ` · ${evidenceTime(capturedAt)}`}</span></small>;
}
