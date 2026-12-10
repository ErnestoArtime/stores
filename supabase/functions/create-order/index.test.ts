import {handleRequest} from './index.ts';
import {registerContractTests} from '../_shared/contract-tests.ts';
registerContractTests(handleRequest,'place_order',201);
