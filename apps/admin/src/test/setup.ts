import { configure } from '@testing-library/react';

// Allow lazy-loaded React routes enough time for initial Vitest ESM transform in jsdom
configure({ asyncUtilTimeout: 5000 });
