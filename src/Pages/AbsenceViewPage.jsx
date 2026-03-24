import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAbsence } from "../Contexts/AbsenceContext";
import { FiTrash2 } from "react-icons/fi";
import { FaFileExcel } from "react-icons/fa";
import * as XLSX from "xlsx";
import api from "../Services/api";
import { absenceService } from "../Services/absenceService";
import { staffService } from "../Services/staffService";
import MultiSelectDropdown from "../Components/MultiSelectDropdown";
import { ConfirmDialog, ToastContainer, useToast } from "../Components/Popups";

import "./Styles/AbsenceViewPage.css";

// ================= ABSENCE TYPE HELPERS =================
const ABSENCE_TYPES = {
  ABSENT_NO_EXCUSE: 10,
  ABSENT_WITH_EXCUSE: 20,
  LATE_NO_EXCUSE: 50,
  LATE_WITH_EXCUSE: 55,
};

const getAbsenceTypeId = (isCurrentlyLate, isCurrentlyExcused, toggleField) => {
  let late = isCurrentlyLate;
  let excused = isCurrentlyExcused;
  if (toggleField === "late") late = !late;
  if (toggleField === "excuse") excused = !excused;
  if (late && excused) return ABSENCE_TYPES.LATE_WITH_EXCUSE;
  if (late && !excused) return ABSENCE_TYPES.LATE_NO_EXCUSE;
  if (!late && excused) return ABSENCE_TYPES.ABSENT_WITH_EXCUSE;
  return ABSENCE_TYPES.ABSENT_NO_EXCUSE;
};

const isLate = (typeId) => typeId === ABSENCE_TYPES.LATE_NO_EXCUSE || typeId === ABSENCE_TYPES.LATE_WITH_EXCUSE;
const hasExcuse = (typeId) => typeId === ABSENCE_TYPES.ABSENT_WITH_EXCUSE || typeId === ABSENCE_TYPES.LATE_WITH_EXCUSE;

const AbsenceViewPage = () => {
  const navigate = useNavigate();
  const { absences, setAbsences, loading, error, getAbsences, removeAbsence, loadAbsences } = useAbsence();
  const { toasts, addToast, removeToast } = useToast();

  const [user, setUser] = useState(null);
  const [grades, setGrades] = useState([]);
  const [classes, setClasses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [studentsWithAbsences, setStudentsWithAbsences] = useState([]);
  const [selectedGrade, setSelectedGrade] = useState("");
  const [selectedClass, setSelectedClass] = useState("");
  const [selectedStudents, setSelectedStudents] = useState([]);
  const [selectedSessions, setSelectedSessions] = useState([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filterLate, setFilterLate] = useState(null);
  const [allStudentsMap, setAllStudentsMap] = useState({});

  const [confirmState, setConfirmState] = useState({
    open: false,
    type: "warning",
    title: "",
    message: "",
    onConfirm: null,
  });

  const userRole = user?.role?.toLowerCase().trim();
  const normalizedRole = (userRole || '').replace(/\s+/g, '');
  const isBoard = normalizedRole === 'board';
  const isTeacher = normalizedRole === 'teacher';
  const isStudent = normalizedRole === 'student';
  const isStudentAffair = normalizedRole === 'studentaffair';

  // Board and Student cannot modify or delete records
  const canModify =
    !isBoard &&
    !isStudent &&
    (normalizedRole === 'superadmin' || normalizedRole === 'teacher' || normalizedRole === 'studentaffair');

  const canDelete = canModify && !isTeacher;

  useEffect(() => {
    const storedUser = localStorage.getItem("user");
    if (storedUser) {
      setUser(JSON.parse(storedUser));
      loadAbsences();
      absenceService.getAllGrades().then(setGrades);
      absenceService.getAllSessions().then(setSessions);
      absenceService.getAllStudents().then(students => {
        const map = {};
        if (Array.isArray(students)) students.forEach(s => { if (s?.id) map[s.id] = s; });
        setAllStudentsMap(map);
      });
    } else {
      navigate("/login");
    }
  }, [loadAbsences, navigate]);

  useEffect(() => {
    if (selectedGrade) {
      absenceService.getClassesByGrade(selectedGrade).then(setClasses);
    } else {
      setClasses([]);
    }
  }, [selectedGrade]);

  useEffect(() => {
    if (!absences?.length) {
      setStudentsWithAbsences([]);
      return;
    }
    const studentMap = new Map();
    absences.forEach(a => {
      if (a?.studentId && !studentMap.has(a.studentId)) {
        studentMap.set(a.studentId, { id: a.studentId, name: a.studentName || "Unknown" });
      }
    });
    setStudentsWithAbsences(Array.from(studentMap.values()).sort((a, b) => a.name.localeCompare(b.name)));
  }, [absences]);

  const toggleAbsenceField = async (absenceId, field) => {
    // Prevent modification if user is Board or Student
    if (isBoard || isStudent) return;

    const target = absences.find((a) => a.id === absenceId);
    if (!target) return;

    const currentlyLate = isLate(target.absenceTypeId);
    const currentlyExcused = hasExcuse(target.absenceTypeId);

    const newTypeId = getAbsenceTypeId(currentlyLate, currentlyExcused, field);

    // Optimistic UI update
    setAbsences((prev) =>
      prev.map((a) => (a.id === absenceId ? { ...a, absenceTypeId: newTypeId } : a))
    );

    try {
      await absenceService.updateAbsenceType(absenceId, newTypeId);
    } catch (err) {
      console.error("Failed to update absence type:", err);
      addToast("Failed to update absence type.", "error");
    }
  };

  const handleRequestDelete = (id) => {
    setConfirmState({
      open: true,
      type: "danger",
      title: "Delete Record",
      message: "Are you sure you want to delete this record?",
      onConfirm: async () => {
        setConfirmState(prev => ({ ...prev, open: false }));
        try {
          await removeAbsence(id);
          addToast("Record deleted.", "success");
        } catch (e) {
          addToast("Failed to delete.", "error");
        }
      }
    });
  };

  const exportToExcel = () => {
    if (!filteredAbsences.length) return;
    const data = filteredAbsences.map(a => ({
      Student: a.studentName,
      Grade: a.grade,
      Class: a.class,
      Session: a.session === -1 ? "Entire Day" : a.session,
      Date: a.date,
      Status: isLate(a.absenceTypeId) ? (hasExcuse(a.absenceTypeId) ? "Late (Excused)" : "Late") : (hasExcuse(a.absenceTypeId) ? "Absent (Excused)" : "Absent")
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Absences");
    XLSX.writeFile(wb, "AbsenceRecords.xlsx");
  };

  const filteredAbsences = useMemo(() => {
    let list = getAbsences({
      grade: selectedGrade,
      class: selectedClass,
      studentIds: selectedStudents,
      sessions: selectedSessions,
    }) || [];

    // STRICT SECURITY: Students can only see their own records
    if (isStudent && user?.id) {
      list = list.filter((a) => String(a.studentId) === String(user.id));
    }

    // STRICT SECURITY: Teachers can only see absences THEY recorded
    if (isTeacher && user?.id) {
      list = list.filter((a) => 
        String(a.lecturerId) === String(user.id) || 
        String(a.userId) === String(user.id) ||
        String(a.recordedBy) === String(user.id)
      );
    }

    if (fromDate || toDate) {
      list = list.filter(a => {
        const d = new Date(a.date);
        if (fromDate && d < new Date(fromDate)) return false;
        if (toDate && d > new Date(toDate)) return false;
        return true;
      });
    }

    if (filterLate !== null) {
      list = list.filter(a => isLate(a.absenceTypeId) === filterLate);
    }

    return list;
  }, [getAbsences, selectedGrade, selectedClass, selectedStudents, selectedSessions, fromDate, toDate, filterLate, isStudent, isTeacher, user?.id]);

  const resetFilters = () => {
    setSelectedGrade("");
    setSelectedClass("");
    setSelectedStudents([]);
    setSelectedSessions([]);
    setFromDate("");
    setToDate("");
    setFilterLate(null);
  };

  return (
    <>
      <ToastContainer toasts={toasts} removeToast={removeToast} />
      {confirmState.open && (
        <ConfirmDialog
          title={confirmState.title}
          message={confirmState.message}
          type={confirmState.type}
          onCancel={() => setConfirmState(prev => ({ ...prev, open: false }))}
          onConfirm={confirmState.onConfirm}
        />
      )}

      <div className="content-area">
        {user && (
          <div className="welcome-section">
            <div className="welcome-content">
              <h1>Welcome, {user.name || user.fullName || "User"}!</h1>
              <p>Manage and monitor student absences.</p>
            </div>
            <button onClick={exportToExcel} className="card-button" style={{ background: 'white', color: '#dc2626' }}>
              <FaFileExcel /> Export Excel
            </button>
          </div>
        )}

        <div className="content-header">
          <h2>Detailed Absence Logs</h2>
        </div>

        <div className="absence-log-filters card">
          {!isStudent && (
            <>
              <div className="filter-group" style={{ minWidth: '240px' }}>
                <MultiSelectDropdown
                  label="Filter by Students"
                  options={studentsWithAbsences.map(s => ({ id: s.id, label: s.name }))}
                  selectedIds={selectedStudents}
                  onChange={(ids) => setSelectedStudents(ids)}
                  placeholder="Select students..."
                  searchable={true}
                />
              </div>
              <div className="filter-group">
                <label>Grade</label>
                <select value={selectedGrade} onChange={(e) => setSelectedGrade(e.target.value)}>
                  <option value="">All Grades</option>
                  {grades.map(g => <option key={g.id} value={g.gradeName}>{g.gradeName}</option>)}
                </select>
              </div>
              <div className="filter-group">
                <label>Class</label>
                <select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)} disabled={!selectedGrade}>
                  <option value="">All Classes</option>
                  {classes.map(c => <option key={c.id} value={c.className}>{c.className}</option>)}
                </select>
              </div>
            </>
          )}
          <div className="filter-group" style={{ minWidth: '240px' }}>
            <MultiSelectDropdown
              label="Filter by Sessions"
              options={[{ id: -1, label: 'Entire Day' }, ...sessions.map(s => ({ id: s.sessionNo, label: `Session ${s.sessionNo}` }))]}
              selectedIds={selectedSessions}
              onChange={(ids) => setSelectedSessions(ids)}
              placeholder="Select sessions..."
            />
          </div>
          <div className="filter-group">
            <label>From Date</label>
            <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>
          <div className="filter-group">
            <label>To Date</label>
            <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
          <div className="filter-group">
            <label>Status</label>
            <select value={filterLate === null ? "" : filterLate ? "late" : "absent"} onChange={(e) => setFilterLate(e.target.value === "" ? null : e.target.value === "late")}>
              <option value="">All</option>
              <option value="late">Late Only</option>
              <option value="absent">Absent Only</option>
            </select>
          </div>
          <div className="filter-group" style={{ alignSelf: 'flex-end' }}>
            <button onClick={resetFilters} className="card-button" style={{ background: '#6c757d' }}>Reset All</button>
          </div>
        </div>

        <div className="current-filters-container">
          <div className="filters-title">Active Filters</div>
          <div className="filters-cards-grid">
            {!isStudent && (
              <>
                <div className="filter-card">
                  <div className="filter-card-label">Grade</div>
                  <div className="filter-card-value">{selectedGrade || "All"}</div>
                </div>
                <div className="filter-card">
                  <div className="filter-card-label">Class</div>
                  <div className="filter-card-value">{selectedClass || "All"}</div>
                </div>
              </>
            )}
            <div className="filter-card">
              <div className="filter-card-label">Sessions</div>
              <div className="filter-card-value">{selectedSessions.length ? `${selectedSessions.length} selected` : "All"}</div>
            </div>
            <div className="filter-card">
              <div className="filter-card-label">From</div>
              <div className="filter-card-value">{fromDate || "—"}</div>
            </div>
            <div className="filter-card">
              <div className="filter-card-label">To</div>
              <div className="filter-card-value">{toDate || "—"}</div>
            </div>
            <div className="filter-card records-card">
              <div className="filter-card-label">Records</div>
              <div className="filter-card-value">{filteredAbsences.length}</div>
            </div>
          </div>
        </div>

        <div className="absence-log-container card">
        <h3>Absence Records</h3>
        <div className="table-container">
          <table className="absence-table">
            <thead>
              <tr>
                <th>Student Name</th>
                <th>Grade</th>
                <th>Class</th>
                <th>Session</th>
                {!(isBoard || isStudent) && <th>Status</th>}
                {(isBoard || isStudent) ? (
                  <th>Absence Status</th>
                ) : (
                  <>
                    <th>Late</th>
                    <th>Excuse</th>
                  </>
                )}
                <th>Date</th>
                <th>Recorded By</th>
                {canDelete && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {filteredAbsences.map((absence) => (
                <tr key={absence.id}>
                  <td className="student-name-cell">{absence.studentName || "Unknown"}</td>
                  <td>{absence.grade || "—"}</td>
                  <td>{absence.class || "—"}</td>
                  <td>
                    {absence.session === -1
                      ? "Entire day"
                      : absence.session
                      ? `Session ${absence.session}`
                      : "—"}
                  </td>
                  {!(isBoard || isStudent) && (
                    <td>
                      <span className={`status-badge ${isLate(absence.absenceTypeId) ? 'status-late' : 'status-absent'}`}>
                        {(isLate(absence.absenceTypeId) ? "Late" : "Absent") +
                          " " +
                          (hasExcuse(absence.absenceTypeId)
                            ? "with Excuse"
                            : "without Excuse")}
                      </span>
                    </td>
                  )}
                  {/* Show enhanced status for Board and Student roles, toggles for Teacher */}
                  {(isBoard || isStudent) ? (
                    <td>
                      {(() => {
                        const late = isLate(absence.absenceTypeId);
                        const excused = hasExcuse(absence.absenceTypeId);

                        const label = (late ? "Late" : "Absent") + " " + (excused ? "with Excuse" : "without Excuse");

                        return (
                          <span className={`status-badge ${late ? 'status-late' : 'status-absent'}`}>
                            {label}
                          </span>
                        );
                      })()}
                    </td>
                  ) : (
                    <>
                      <td>
                        <label className="modern-switch late">
                          <input
                            type="checkbox"
                            checked={isLate(absence.absenceTypeId)}
                            onChange={() => toggleAbsenceField(absence.id, "late")}
                            disabled={loading || !canModify}
                          />
                          <span className="slider round" />
                        </label>
                      </td>
                      <td>
                        <label className="modern-switch">
                          <input
                            type="checkbox"
                            checked={hasExcuse(absence.absenceTypeId)}
                            onChange={() => toggleAbsenceField(absence.id, "excuse")}
                            disabled={loading || !canModify}
                          />
                          <span className="slider round" />
                        </label>
                      </td>
                    </>
                  )}
                  <td>
                    {absence.dateOfAbsence
                      ? new Date(absence.dateOfAbsence).toLocaleDateString()
                      : absence.date
                        ? new Date(absence.date).toLocaleDateString()
                        : "—"}
                  </td>
                  <td>
                    {absence.lecturerName || "N/A"}
                  </td>
                  {canDelete && (
                    <td>
                      <button
                        className="delete-btn"
                        onClick={() => handleRequestDelete(absence.id)}
                        title="Delete record"
                        disabled={loading}
                        style={{
                          background: "none",
                          border: "none",
                          color: "#dc2626",
                          cursor: loading ? "not-allowed" : "pointer",
                          fontSize: "1.1rem",
                          opacity: loading ? 0.5 : 1,
                        }}
                      >
                        <FiTrash2 />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
    </>
  );
};

export default AbsenceViewPage;
