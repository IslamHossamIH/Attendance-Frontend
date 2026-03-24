import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
    IoCalendarOutline, IoLogOutOutline,
    IoCreateOutline, IoListOutline,
    IoPersonOutline, IoCloseOutline
} from 'react-icons/io5';

import logo from '../../assets/logos.png';

const TeacherSidebar = ({ user, isOpen, toggleSidebar }) => {
    const navigate = useNavigate();
    const location = useLocation();

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('userRole');
        localStorage.removeItem('user');
        navigate('/login');
    };

    const handleNavigate = (path) => {
        navigate(path);
    };

    const navItems = [
        { path: '/dashboard', label: 'Dashboard', icon: <IoCalendarOutline className="nav-icon" /> },
        { path: '/absence-entry', label: 'Absence Entry', icon: <IoCreateOutline className="nav-icon" /> },
        { path: '/attendance-view', label: 'Attendance View', icon: <IoListOutline className="nav-icon" /> },
        { path: '/profile', label: 'Profile', icon: <IoPersonOutline className="nav-icon" /> },
    ];

    const getFilteredNavItems = () => {
        const userRole = user?.role?.toLowerCase().trim();

        if (userRole === 'teacher') {
            return navItems.filter(item => 
                item.path === '/absence-entry' || 
                item.path === '/dashboard' || 
                item.path === '/attendance-view' || 
                item.path === '/profile'
            );
        }

        if (userRole === 'board' || userRole === 'student') {
            return navItems.filter(item => 
                item.path === '/dashboard' || 
                item.path === '/attendance-view' || 
                item.path === '/profile'
            );
        }

        return navItems;
    };

    return (
        <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
            <div className="logo-container">
                <img src={logo} alt="Logo" className="logo" />
                <div className="logo-text">
                    <div className="brand-name">ElSewedy</div>
                    <div className="company-name">Electrometer</div>
                </div>
                <div className="sidebar-close-btn" onClick={toggleSidebar}>
                    <IoCloseOutline />
                </div>
            </div>

            <div className="user-profile">
                <img 
                    src={user?.imageP || "https://ui-avatars.com/api/?name=" + (user?.name || "Ahmed")} 
                    alt="Profile" 
                    className="profile-pic-small" 
                />
                <div className="user-info">
                    <div className="user-name">{user?.name || "Ahmed Elroby"}</div>
                    <div className="user-role">{user?.role || "studentaffair"}</div>
                </div>
            </div>

            <nav className="nav-menu">
                <ul className="nav-submenu">
                    {getFilteredNavItems().map(item => (
                        <li
                            key={item.label}
                            onClick={() => handleNavigate(item.path)}
                            className={location.pathname === item.path ? 'active' : ''}
                        >
                            {item.icon} {item.label}
                        </li>
                    ))}
                </ul>
            </nav>

            <button
                type="button"
                className="logout-btn"
                onClick={handleLogout}
                aria-label="Log out"
            >
                <IoLogOutOutline className="nav-icon" /> Logout
            </button>
        </aside>
    );
};

export default TeacherSidebar;
