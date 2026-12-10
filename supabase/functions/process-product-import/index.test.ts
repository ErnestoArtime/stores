import {handleRequest} from './index.ts';
import {registerContractTests} from '../_shared/contract-tests.ts';
registerContractTests(handleRequest,'import_products',200);
