import React from 'react';
import { createRoot } from 'react-dom/client';
import { ClerkProvider } from '@clerk/react';
import AuthGate, { AuthKeyRequired } from './AuthGate.jsx';
import './styles.css';

const publishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    {publishableKey ? (
      <ClerkProvider publishableKey={publishableKey}>
        <AuthGate />
      </ClerkProvider>
    ) : (
      <AuthKeyRequired />
    )}
  </React.StrictMode>
);
