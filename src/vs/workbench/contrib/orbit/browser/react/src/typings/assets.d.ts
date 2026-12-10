/*--------------------------------------------------------------------------------------
 *  Copyright 2025 Aster Editor. All rights reserved.
 *  Licensed under the Apache License, Version 2.0. See LICENSE.txt for more information.
 *--------------------------------------------------------------------------------------*/

// The React pipeline bundles styles with tsup; TypeScript only needs to accept the
// side-effect imports so the sources can be type-checked.
declare module '*.css';
