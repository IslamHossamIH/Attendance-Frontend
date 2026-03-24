import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import api from "../Services/api";
import { absenceService } from "../Services/absenceService";
import MultiSelectDropdown from "../Components/MultiSelectDropdown";
import { ToastContainer, useToast } from "../Components/Popups";

import "./Styles/AbsenceRecordPage.css";

/* =================================================================
   Main AbsenceRecordPage (Exact Sync from StudentDashboard.js)
   ================================================================= */
const AbsenceRecordPage = () => {
  const navigate = useNavigate();
  const { toasts, addToast, removeToast } = useToast();
  const [user, setUser] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingSessions, setIsLoadingSessions] = useState(false);

  const persistedStateRef = useRef(null);

  // filters
  const [selectedGrade, setSelectedGrade] = useState(""); // gradeId
  const [selectedClass, setSelectedClass] = useState(""); // classId
  const [selectedSessions, setSelectedSessions] = useState([]); // Array of session numbers
  const [isSessionDropdownOpen, setIsSessionDropdownOpen] = useState(false);
  const dropdownRef = useRef(null);

  // Click outside to close dropdown
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsSessionDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [dropdownRef]);

  // backend data
  const [availableGrades, setAvailableGrades] = useState([]);
  const [availableClasses, setAvailableClasses] = useState([]);
  const [availableSessions, setAvailableSessions] = useState([]);

  // students
  const [students, setStudents] = useState([]);

  // statuses  { studentId: { isPresent: bool, hasExcuse: bool } }
  const [studentStatuses, setStudentStatuses] = useState({});

  useEffect(() => {
    const now = new Date();
    const todayStr = now.toISOString().split("T")[0];
    try {
      const keysToRemove = [];
      for (let i = 0; i < sessionStorage.length; i++) {
        const key = sessionStorage.key(i);
        if (!key || !key.startsWith("attendance_session_")) continue;
        const raw = sessionStorage.getItem(key);
        if (!raw) {
          keysToRemove.push(key);
          continue;
        }
        try {
          const parsed = JSON.parse(raw);
          const expiresAt =
            parsed && parsed.expiresAt
              ? new Date(parsed.expiresAt).getTime()
              : 0;
          const isExpired = expiresAt && expiresAt <= now.getTime();
          const isNotToday = parsed && parsed.date && parsed.date !== todayStr;
          if (isExpired || isNotToday) keysToRemove.push(key);
        } catch (e) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => sessionStorage.removeItem(k));
    } catch (e) {}
    const msUntilMidnight =
      new Date(new Date().setHours(24, 0, 0, 0)).getTime() - now.getTime();
    const timer = setTimeout(() => {
      try {
        const keys = [];
        for (let i = 0; i < sessionStorage.length; i++) {
          const key = sessionStorage.key(i);
          if (key && key.startsWith("attendance_session_")) keys.push(key);
        }
        keys.forEach((k) => sessionStorage.removeItem(k));
      } catch (e) {}
    }, msUntilMidnight);
    return () => clearTimeout(timer);
  }, []);

  // load user
  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    } else {
      navigate("/login");
    }
  }, [navigate]);

  // Restore dashboard state
  useEffect(() => {
    if (!user?.id) return;

    try {
      const key = `attendance_session_${user.id}`;
      const raw = sessionStorage.getItem(key);
      if (!raw) return;

      const parsed = JSON.parse(raw);
      const todayStr = new Date().toISOString().split("T")[0];
      if (!parsed || parsed.date !== todayStr) return;

      persistedStateRef.current = parsed;

      if (parsed.selectedGrade) setSelectedGrade(String(parsed.selectedGrade));
      if (parsed.selectedClass) setSelectedClass(String(parsed.selectedClass));
      if (Array.isArray(parsed.selectedSessions)) {
        setSelectedSessions(
          parsed.selectedSessions
            .map((s) => parseInt(s))
            .filter((n) => !Number.isNaN(n))
            .sort((a, b) => a - b)
        );
      }
      if (parsed.studentStatuses && typeof parsed.studentStatuses === "object") {
        setStudentStatuses(parsed.studentStatuses);
      }
    } catch (e) {
      // ignore invalid persisted data
    }
  }, [user?.id]);

  // load grades
  useEffect(() => {
    const loadGrades = async () => {
      try {
        setIsLoading(true);
        const response = await api.get("/api/Grade");
        if (response.status === 200 && Array.isArray(response.data)) {
          const gradeOrder = {
            junior: 1, juniors: 1,
            wheeler: 2, wheelers: 2,
            senior: 3, seniors: 3,
          };

          const sortedGrades = response.data.sort((a, b) => {
            const gradeA = a.gradeName.toLowerCase().trim();
            const gradeB = b.gradeName.toLowerCase().trim();
            return (gradeOrder[gradeA] || 99) - (gradeOrder[gradeB] || 99);
          });

          setAvailableGrades(sortedGrades);
        }
      } catch (error) {
        console.error("Error loading grades:", error);
        if (error.response?.status === 401) {
          navigate("/login");
        }
      } finally {
        setIsLoading(false);
      }
    };

    loadGrades();
  }, [navigate]);

  // load classes when grade changes
  useEffect(() => {
    const loadClassesForGrade = async () => {
      if (!selectedGrade) {
        setAvailableClasses([]);
        setSelectedClass("");
        setAvailableSessions([]);
        setSelectedSessions([]);
        return;
      }

      try {
        setIsLoading(true);
        const resp = await api.get(`/api/Classes/by-grade/${selectedGrade}`);
        if (resp.status === 200 && Array.isArray(resp.data)) {
          setAvailableClasses(resp.data);
        }
      } catch (err) {
        console.error("Error fetching classes:", err);
        setAvailableClasses([]);
      } finally {
        setIsLoading(false);
      }
    };

    loadClassesForGrade();
  }, [selectedGrade]);

  // load sessions when class changes
  useEffect(() => {
    const loadSessions = async () => {
      if (selectedClass) {
        try {
          setIsLoadingSessions(true);
          const response = await api.get("/api/Session");
          if (response.status === 200 && Array.isArray(response.data) && response.data.length > 0) {
            const sessions = response.data
              .map((s) => ({
                sessionNo: parseInt(s.sessionNo),
                name: s.displayName || `Session ${s.sessionNo}`,
              }))
              .sort((a, b) => a.sessionNo - b.sessionNo);
            setAvailableSessions(sessions);
          } else {
            const defaultSessions = Array.from({ length: 8 }, (_, i) => ({
              sessionNo: i + 1,
              name: `Session ${i + 1}`,
            }));
            setAvailableSessions(defaultSessions);
          }
        } catch (error) {
          console.error("Error loading sessions:", error);
          const defaultSessions = Array.from({ length: 8 }, (_, i) => ({
            sessionNo: i + 1,
            name: `Session ${i + 1}`,
          }));
          setAvailableSessions(defaultSessions);
        } finally {
          setIsLoadingSessions(false);
        }
      } else {
        setAvailableSessions([]);
      }
    };

    loadSessions();
  }, [selectedClass]);

  // load students
  useEffect(() => {
    const loadStudents = async () => {
      if (selectedGrade && selectedClass && selectedSessions.length > 0) {
        try {
          setIsLoading(true);
          const response = await api.get("/api/StudentExtension/FetchStudentsForAbsence", {
            params: {
              classId: parseInt(selectedClass),
              gradeId: parseInt(selectedGrade),
            },
          });

          if (response.status === 200 && Array.isArray(response.data)) {
            const mapped = response.data.map((s) => ({
              id: s.studentId,
              name: s.studentName,
            }));
            setStudents(mapped);

            const initial = {};
            mapped.forEach((student) => {
              initial[student.id] = {
                isPresent: true,
                hasExcuse: false,
                isLate: false,
              };
            });

            // Merge persisted statuses
            try {
              const persisted = persistedStateRef.current;
              const todayStr = new Date().toISOString().split("T")[0];
              if (
                persisted &&
                persisted.date === todayStr &&
                String(persisted.selectedGrade || "") === String(selectedGrade) &&
                String(persisted.selectedClass || "") === String(selectedClass) &&
                Array.isArray(persisted.selectedSessions) &&
                persisted.selectedSessions.join(",") === selectedSessions.join(",") &&
                persisted.studentStatuses
              ) {
                Object.entries(persisted.studentStatuses).forEach(([id, st]) => {
                  const sid = parseInt(id);
                  if (initial[sid]) {
                    initial[sid] = { ...initial[sid], ...st };
                  }
                });
              }
            } catch (e) {}

            setStudentStatuses(initial);
          } else {
            setStudents([]);
            setStudentStatuses({});
          }
        } catch (error) {
          console.error("Error loading students:", error);
          setStudents([]);
          setStudentStatuses({});
        } finally {
          setIsLoading(false);
        }
      } else {
        setStudents([]);
        setStudentStatuses({});
      }
    };

    loadStudents();
  }, [selectedGrade, selectedClass, selectedSessions]);

  // handle updates
  const handleStudentUpdate = (studentId, updatedValues) => {
    setStudentStatuses((prev) => {
      const current = prev[studentId] || { isPresent: true, hasExcuse: false, isLate: false };
      const next = { ...current, ...updatedValues };

      // Mutual exclusivity: if marked as Absent (isPresent: false), it cannot be Late.
      if (updatedValues.isPresent === false) {
        next.isLate = false;
      }
      // If marked as Late, it must be Present (in class but late)
      if (updatedValues.isLate === true) {
        next.isPresent = true;
      }

      return {
        ...prev,
        [studentId]: next,
      };
    });
  };

  // persist state
  useEffect(() => {
    if (!user?.id) return;
    try {
      const todayStr = new Date().toISOString().split("T")[0];
      const expiresAt = new Date(new Date().setHours(24, 0, 0, 0)).toISOString();
      const payload = {
        date: todayStr,
        expiresAt,
        selectedGrade,
        selectedClass,
        selectedSessions,
        studentStatuses,
      };
      sessionStorage.setItem(`attendance_session_${user.id}`, JSON.stringify(payload));
    } catch (e) {}
  }, [user?.id, selectedGrade, selectedClass, selectedSessions, studentStatuses]);

  // save attendance
  const handleSaveAttendance = async () => {
    if (!selectedGrade || !selectedClass || selectedSessions.length === 0) {
      addToast("Please select Grade, Class, and at least one Session.", "warning");
      return;
    }

    if (students.length === 0) {
      addToast("No students found for the selected class.", "info");
      return;
    }

    setIsSaving(true);
    try {
      const todayStr = new Date().toISOString().split("T")[0];
      let totalSuccessCount = 0;
      let totalErrorCount = 0;
      let totalSkippedCount = 0;

      let existingAbsenceKeys = new Set();
      try {
        const existing = await absenceService.getAllAbsences();
        existingAbsenceKeys = new Set(
          existing.map(a => `${a.studentId}|${a.session}|${a.date}|${a.lecturerId}`)
        );
      } catch (e) {}

      for (const sessionNum of selectedSessions) {
        for (const [studentIdStr, data] of Object.entries(studentStatuses)) {
          const studentId = parseInt(studentIdStr);
          if (data.isPresent && !data.isLate) continue;

          const duplicateKey = `${studentId}|${sessionNum}|${todayStr}|${user?.id}`;
          if (existingAbsenceKeys.has(duplicateKey)) {
            totalSkippedCount++;
            continue;
          }

          try {
            const absencePayload = {
              studentId,
              classId: parseInt(selectedClass),
              dateOfAbsence: todayStr,
              lectuerID: user?.id,
              sessionID: sessionNum,
              absenceTypeId: data.isLate ? (data.hasExcuse ? 55 : 50) : (data.hasExcuse ? 20 : 10),
            };

            await api.post("/api/Absence/AddAbsenceRecord", absencePayload);
            totalSuccessCount++;
          } catch (err) {
            totalErrorCount++;
          }
        }
      }

      if (totalErrorCount === 0 && totalSuccessCount > 0) {
        addToast(`Saved ${totalSuccessCount} records.${totalSkippedCount > 0 ? ` Skipped ${totalSkippedCount} duplicates.` : ""}`, "success");
      } else if (totalSuccessCount > 0) {
        addToast(`Partially saved: ${totalSuccessCount} successful, ${totalErrorCount} failed.`, "warning");
      } else if (totalErrorCount > 0) {
        addToast("Failed to save absences.", "error");
      } else {
        addToast(totalSkippedCount > 0 ? `Skipped ${totalSkippedCount} duplicates.` : "No absences recorded.", "info");
      }
    } catch (error) {
      addToast(`Error: ${error.message}`, "error");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyAttendance = () => {
    if (Object.keys(studentStatuses).length === 0) return;
    localStorage.setItem("attendance_clipboard", JSON.stringify(studentStatuses));
    addToast("Records copied.", "success");
  };

  const handlePasteAttendance = () => {
    try {
      const storedData = localStorage.getItem("attendance_clipboard");
      if (!storedData) {
        addToast("No copied records found.", "info");
        return;
      }
      const clipboardData = JSON.parse(storedData);
      setStudentStatuses(prev => {
        const next = { ...prev };
        let count = 0;
        students.forEach(s => {
          if (clipboardData[s.id]) {
            next[s.id] = { ...next[s.id], ...clipboardData[s.id] };
            count++;
          }
        });
        if (count > 0) addToast(`Pasted for ${count} students.`, "success");
        return next;
      });
    } catch (e) {
      addToast("Failed to paste records.", "error");
    }
  };

  const handleSessionToggle = (sessionNo) => {
    setSelectedSessions(prev => 
      prev.includes(sessionNo) ? prev.filter(s => s !== sessionNo) : [...prev, sessionNo].sort((a,b) => a-b)
    );
  };

  const handleSelectAllSessions = () => {
    if (selectedSessions.length === availableSessions.length) {
      setSelectedSessions([]);
    } else {
      setSelectedSessions(availableSessions.map(s => s.sessionNo));
    }
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      <div className="content-area">
        {user && (
          <div className="welcome-section">
            <div className="welcome-content">
              <h1>Welcome, {user.name || user.fullName || "User"}!</h1>
              <p>Here's what's happening with attendance today.</p>
            </div>
          </div>
        )}

        <div className="content-header">
          <h2>Record Student Absences</h2>
        </div>

        <div className="card attendance-filters">
          <div className="filter-group">
            <label>Grade</label>
            <select value={selectedGrade} onChange={(e) => setSelectedGrade(e.target.value)}>
              <option value="">Select Grade</option>
              {availableGrades.map(g => <option key={g.id} value={g.id}>{g.gradeName}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label>Class</label>
            <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} disabled={!selectedGrade}>
              <option value="">Select Class</option>
              {availableClasses.map(c => <option key={c.id} value={c.id}>{c.className}</option>)}
            </select>
          </div>
          <div className="filter-group" style={{ flex: 2 }}>
            <label>Sessions</label>
            <MultiSelectDropdown
              options={availableSessions.map(s => ({ id: s.sessionNo, label: s.name }))}
              selectedIds={selectedSessions}
              onChange={setSelectedSessions}
              placeholder="Select Sessions..."
              selectAllExcludeIds={[]}
            />
          </div>
        </div>

        {selectedSessions.length > 0 && students.length > 0 && (
          <div className="students-list-container card">
            <div className="table-controls" style={{ marginBottom: '20px', display: 'flex', gap: '10px' }}>
              <button className="card-button" onClick={handleSaveAttendance} disabled={isSaving}>
                {isSaving ? "Saving..." : "Save All Absences"}
              </button>
              <button className="card-button" style={{ background: '#4a5568' }} onClick={handleCopyAttendance}>Copy</button>
              <button className="card-button" style={{ background: '#4a5568' }} onClick={handlePasteAttendance}>Paste</button>
            </div>
            
            <div className="table-wrapper">
              <table className="attendance-table">
                <thead>
                  <tr>
                    <th>Student Name</th>
                    <th>Status</th>
                    <th>Excuse</th>
                    <th>Late</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map(s => {
                    const status = studentStatuses[s.id] || { isPresent: true, hasExcuse: false, isLate: false };
                    return (
                      <tr key={s.id}>
                        <td className="student-name-cell">{s.name}</td>
                        <td className="status-cell">
                          <div className="modern-status-toggle">
                            <button 
                              className={`status-option present ${status.isPresent ? "active" : ""}`}
                              onClick={() => handleStudentUpdate(s.id, { isPresent: true })}
                            >
                              <span className="dot"></span> Present
                            </button>
                            <button 
                              className={`status-option absent ${!status.isPresent ? "active" : ""}`}
                              onClick={() => handleStudentUpdate(s.id, { isPresent: false })}
                            >
                              <span className="dot"></span> Absent
                            </button>
                          </div>
                        </td>
                        <td className="toggle-cell">
                          <label className="modern-switch">
                            <input 
                              type="checkbox" 
                              checked={status.hasExcuse} 
                              onChange={(e) => handleStudentUpdate(s.id, { hasExcuse: e.target.checked })}
                            />
                            <span className="slider round"></span>
                          </label>
                        </td>
                        <td className="toggle-cell">
                          <label className="modern-switch late">
                            <input 
                              type="checkbox" 
                              checked={status.isLate} 
                              onChange={(e) => handleStudentUpdate(s.id, { isLate: e.target.checked })}
                            />
                            <span className="slider round"></span>
                          </label>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </>
  );
};

export default AbsenceRecordPage;
